using System.Runtime.InteropServices;
using System.Text.Json;
using FC.SDK;
using FC.SDK.Canon;

if (args.Length != 1 || args[0] != "--server")
    return 2;

if (OperatingSystem.IsMacOS())
{
    NativeLibrary.SetDllImportResolver(typeof(LibUsbDotNet.UsbDevice).Assembly, (name, _, _) =>
    {
        if (name != "libusb-1.0")
            return IntPtr.Zero;

        string? configured = Environment.GetEnvironmentVariable("EVENT_BOOTH_FCSDK_LIBUSB");
        if (!string.IsNullOrWhiteSpace(configured))
            return NativeLibrary.Load(configured);

        foreach (var path in new[] { "/opt/homebrew/lib/libusb-1.0.dylib", "/usr/local/lib/libusb-1.0.dylib" })
            if (NativeLibrary.TryLoad(path, out var library))
                return library;

        return IntPtr.Zero;
    });
}

var result = await new PreviewBridge().RunAsync();
Environment.Exit(result); // The USB library can keep an event thread alive after disposal.
return result;

sealed class PreviewBridge
{
    private CanonCamera? camera;
    private bool sessionOpen;
    private bool liveView;
    private int connectionLost;

    public async Task<int> RunAsync()
    {
        try
        {
            while (true)
            {
                var input = Task.Run(Console.ReadLine);
                if (camera is not null && await Task.WhenAny(input, Task.Delay(TimeSpan.FromSeconds(8))) != input)
                    return 0;
                if (await input is not { } line)
                    return 0;

                string? command;
                try
                {
                    using var request = JsonDocument.Parse(line);
                    command = request.RootElement.GetProperty("command").GetString();
                }
                catch (Exception error) when (error is JsonException or InvalidOperationException or KeyNotFoundException)
                {
                    Reply(new { success = false, message = "Permintaan FC.SDK tidak valid." });
                    continue;
                }

                if (command is not ("status" or "preview"))
                {
                    Reply(new { success = false, message = "Bridge FC.SDK mendukung status dan live view." });
                    continue;
                }

                try
                {
                    using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(4));
                    await ConnectAsync(timeout.Token);
                    if (command == "status")
                    {
                        Reply(new
                        {
                            success = true, connected = true, camera = new { model = camera!.Model },
                            capabilities = new { preview = true, capture = false, settings = false }
                        });
                    }
                    else
                    {
                        byte[] jpeg = await ReadPreviewAsync(timeout.Token);
                        Reply(new { success = true, image_base64 = Convert.ToBase64String(jpeg) });
                    }
                }
                catch (Exception error)
                {
                    // A failed PTP session can't safely produce a fresh frame or a connected status.
                    // Let the backend start a clean worker on its next request.
                    Reply(new { success = false, message = error.Message, restart_required = true });
                    return 1;
                }
            }
        }
        finally
        {
            await CloseAsync();
        }
    }

    private async Task ConnectAsync(CancellationToken token)
    {
        if (Volatile.Read(ref connectionLost) != 0)
            throw new IOException("Koneksi USB FC.SDK terputus.");
        if (camera is not null)
            return;

        if (OperatingSystem.IsWindows())
        {
            var devices = CanonCamera.EnumerateWpdCameras().ToArray();
            if (devices.Length != 1)
                throw new IOException("Sambungkan tepat satu kamera Canon melalui USB.");
            camera = await CanonCamera.ConnectWpdAutoAsync(devices[0].DeviceId, ct: token);
        }
        else
        {
            var devices = CanonCamera.EnumerateUsbCameras().ToArray();
            if (devices.Length != 1)
                throw new IOException("Sambungkan tepat satu kamera Canon melalui USB.");
            camera = CanonCamera.ConnectUsb(devices[0]);
        }

        var result = await camera.OpenSessionAsync(token);
        if (result != EdsError.OK)
            throw new IOException($"FC.SDK gagal membuka sesi kamera: {result}.");
        sessionOpen = true;
        camera.ConnectionLost += (_, _) => Volatile.Write(ref connectionLost, 1);
        camera.StartEventPolling(TimeSpan.FromMilliseconds(200));
    }

    private async Task<byte[]> ReadPreviewAsync(CancellationToken token)
    {
        if (!liveView)
        {
            var result = await camera!.StartLiveViewAsync(token);
            if (result != EdsError.OK)
                throw new IOException($"Live view FC.SDK gagal: {result}.");
            liveView = true;
        }

        while (Volatile.Read(ref connectionLost) == 0)
        {
            token.ThrowIfCancellationRequested();
            var (result, jpeg) = await camera!.GetLiveViewFrameAsync(token);
            if (result == EdsError.OK && jpeg.Length > 2 && jpeg[0] == 0xff && jpeg[1] == 0xd8)
                return jpeg;
            await Task.Delay(20, token);
        }
        throw new IOException("Koneksi USB FC.SDK terputus saat membaca live view.");
    }

    private async Task CloseAsync()
    {
        if (camera is not { } active)
            return;

        try
        {
            using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(1));
            await Task.Run(async () =>
            {
                try
                {
                    if (sessionOpen)
                    {
                        await active.StopEventPollingAsync();
                        if (liveView)
                            await active.StopLiveViewAsync(timeout.Token);
                        await active.CloseSessionAsync(timeout.Token);
                    }
                }
                finally
                {
                    await active.DisposeAsync();
                }
            }).WaitAsync(timeout.Token);
        }
        catch (Exception error)
        {
            Console.Error.WriteLine($"FC.SDK gagal menutup sesi: {error.Message}");
        }
    }

    private static void Reply(object message)
    {
        Console.WriteLine(JsonSerializer.Serialize(message));
        Console.Out.Flush();
    }
}
