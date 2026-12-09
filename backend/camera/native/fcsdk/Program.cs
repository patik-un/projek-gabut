using System.Runtime.InteropServices;
using System.Text.Json;
using System.Threading.Channels;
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

using var connectionLost = new CancellationTokenSource();
var result = await new PreviewBridge(connectionLost).RunAsync();
Environment.Exit(result); // The USB library can keep an event thread alive after disposal.
return result;

sealed class PreviewBridge(CancellationTokenSource connectionLost)
{
    private CanonCamera? camera;
    private bool sessionOpen;
    private bool liveView;
    private bool autofocusRequested;
    private bool captureToHost;
    private readonly Channel<uint> addedHandles = Channel.CreateUnbounded<uint>();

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
                string? outputPath = null;
                JsonElement settings = default;
                try
                {
                    using var request = JsonDocument.Parse(line);
                    command = request.RootElement.GetProperty("command").GetString();
                    if (command == "settings")
                    {
                        settings = request.RootElement.GetProperty("settings").Clone();
                        if (settings.ValueKind != JsonValueKind.Object)
                        {
                            Reply(new { success = false, message = "Pengaturan kamera tidak valid." });
                            continue;
                        }
                    }
                    if (command == "capture")
                    {
                        if (!request.RootElement.TryGetProperty("output_path", out var outputPathElement) ||
                            outputPathElement.ValueKind != JsonValueKind.String ||
                            string.IsNullOrWhiteSpace(outputPath = outputPathElement.GetString()))
                        {
                            Reply(new { success = false, message = "Path output capture tidak valid." });
                            continue;
                        }
                    }
                }
                catch (Exception error) when (error is JsonException or InvalidOperationException or KeyNotFoundException)
                {
                    Reply(new { success = false, message = "Permintaan FC.SDK tidak valid." });
                    continue;
                }

                if (command is not ("status" or "preview" or "capture" or "autofocus" or "settings"))
                {
                    Reply(new { success = false, message = "Perintah FC.SDK tidak didukung." });
                    continue;
                }

                try
                {
                    var timeoutDuration = command == "capture"
                        ? TimeSpan.FromSeconds(35)
                        : TimeSpan.FromSeconds(command == "settings" ? 6 : 4);
                    using var timeout = CancellationTokenSource.CreateLinkedTokenSource(connectionLost.Token);
                    timeout.CancelAfter(timeoutDuration);
                    await ConnectAsync(timeout.Token);
                    if (command == "status")
                    {
                        Reply(new
                        {
                            success = true, connected = true, camera = new { model = camera!.Model },
                            capabilities = new { preview = true, capture = true, settings = true, autofocus = camera.SupportsLiveViewAutoFocus }
                        });
                    }
                    else if (command == "preview")
                    {
                        byte[] jpeg = await ReadPreviewAsync(timeout.Token);
                        Reply(new { success = true, image_base64 = Convert.ToBase64String(jpeg) });
                    }
                    else if (command == "autofocus")
                    {
                        if (!liveView || !camera!.SupportsLiveViewAutoFocus)
                        {
                            Reply(new { success = false, message = "Autofokus memerlukan kamera FC.SDK yang mendukungnya dan live preview aktif." });
                            continue;
                        }
                        await CancelAutofocusAsync(camera, timeout.Token);
                        autofocusRequested = true;
                        var focusResult = await RetryBusyAsync(camera, camera.AutoFocusLiveViewAsync, timeout.Token);
                        autofocusRequested = focusResult == EdsError.OK;
                        Reply(focusResult == EdsError.OK
                            ? (object)new { success = true }
                            : new { success = false, message = $"FC.SDK gagal meminta autofokus: {focusResult}." });
                    }
                    else if (command == "settings")
                    {
                        await ApplySettingsAsync(settings, timeout.Token);
                    }
                    else
                    {
                        await CaptureAsync(outputPath!, timeout.Token);
                        Reply(new { success = true, output_path = outputPath });
                    }
                }
                catch (Exception error)
                {
                    var message = connectionLost.IsCancellationRequested
                        ? "Koneksi USB FC.SDK terputus. Sambungkan kembali kamera, lalu coba lagi."
                        : error is OperationCanceledException && command == "capture"
                            ? "Waktu pengambilan atau transfer foto FC.SDK habis. Cek koneksi USB dan pilih JPEG atau RAW+JPEG pada kamera."
                            : error.Message;
                    // Close the camera session before asking the backend to restart this worker.
                    await CloseAsync();
                    Reply(new { success = false, message, restart_required = true });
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
        token.ThrowIfCancellationRequested();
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
        camera.ConnectionLost += (_, _) => connectionLost.Cancel();
        camera.ObjectAdded += (_, args) =>
        {
            if (Volatile.Read(ref captureToHost))
                addedHandles.Writer.TryWrite(args.ObjectHandle);
        };
        camera.StartEventPolling(TimeSpan.FromMilliseconds(200));
    }

    private async Task<byte[]> ReadPreviewAsync(CancellationToken token)
    {
        if (!liveView)
        {
            var result = await RetryBusyAsync(camera!, camera!.StartLiveViewAsync, token);
            if (result != EdsError.OK)
                throw new IOException($"Live view FC.SDK gagal: {result}.");
            liveView = true;
        }

        while (true)
        {
            token.ThrowIfCancellationRequested();
            var (result, jpeg) = await camera!.GetLiveViewFrameAsync(token);
            if (result == EdsError.OK && jpeg.Length > 2 && jpeg[0] == 0xff && jpeg[1] == 0xd8)
                return jpeg;
            await Task.Delay(20, token);
        }
    }

    private async Task CancelAutofocusAsync(CanonCamera active, CancellationToken token)
    {
        if (!autofocusRequested)
            return;
        var result = await RetryBusyAsync(active, active.CancelAutoFocusAsync, token);
        if (result != EdsError.OK)
            throw new IOException($"FC.SDK gagal menghentikan autofokus: {result}.");
        autofocusRequested = false;
    }

    private async Task ApplySettingsAsync(JsonElement settings, CancellationToken token)
    {
        var active = camera!;
        var applied = new List<string>();
        var rejected = new List<string>();

        string? Value(string name) =>
            settings.TryGetProperty(name, out var value) ? value.ToString() : null;

        async Task<bool> ApplyAsync(string label, Func<CancellationToken, Task<EdsError>> write)
        {
            var result = await RetryBusyAsync(active, write, token);
            if (result == EdsError.OK)
            {
                applied.Add(label);
                return true;
            }
            rejected.Add(label);
            return false;
        }

        if (Value("iso") is { } iso)
        {
            if (Enum.TryParse(iso == "auto" ? "Auto" : $"ISO_{iso}", out EdsISOSpeed speed))
                await ApplyAsync("ISO", ct => active.SetISOAsync(speed, ct));
            else
                rejected.Add("ISO");
        }
        if (Value("shutter_speed") is { } shutter && shutter != "auto")
        {
            if (Enum.TryParse($"Tv_{shutter.Replace('/', '_')}", out EdsTv speed))
                await ApplyAsync("Shutter speed", ct => active.SetShutterSpeedAsync(speed, ct));
            else
                rejected.Add("Shutter speed");
        }
        if (Value("aperture") is { } aperture && aperture != "auto")
        {
            if (aperture.StartsWith("f/") && Enum.TryParse($"Av_{aperture[2..].Replace('.', '_')}", out EdsAv stop))
                await ApplyAsync("Aperture", ct => active.SetApertureAsync(stop, ct));
            else
                rejected.Add("Aperture");
        }
        if (Value("white_balance_mode") is { } whiteBalance)
        {
            if (whiteBalance == "auto")
                await ApplyAsync("White balance", ct => active.SetWhiteBalanceAsync(EdsWhiteBalance.Auto, ct));
            else if (whiteBalance == "manual" && uint.TryParse(Value("white_balance_kelvin"), out var kelvin)
                && kelvin is >= 2800 and <= 10000 && kelvin % 100 == 0)
            {
                if (await ApplyAsync("Mode white balance", ct => active.SetWhiteBalanceAsync(EdsWhiteBalance.ColorTemperature, ct)))
                    await ApplyAsync("Suhu warna", ct => active.SetColorTemperatureAsync(kelvin, ct));
            }
            else
                rejected.Add("White balance");
        }

        var messages = new List<string>();
        if (applied.Count > 0) messages.Add($"Diterapkan: {string.Join(", ", applied)}.");
        if (rejected.Count > 0) messages.Add($"Ditolak kamera: {string.Join(", ", rejected)}.");
        Reply(new { success = true, applied, rejected, message = messages.Count > 0
            ? string.Join(" ", messages) : "Pilih pengaturan kamera." });
    }

    private static async Task<EdsError> RetryBusyAsync(
        CanonCamera active, Func<CancellationToken, Task<EdsError>> operation, CancellationToken token)
    {
        for (int attempt = 0; ; attempt++)
        {
            token.ThrowIfCancellationRequested();
            var result = await operation(token);
            if (result != EdsError.DeviceBusy || attempt == 3)
                return result;
            await active.DrainEventsAsync(token);
            await Task.Delay(TimeSpan.FromMilliseconds(100 * (attempt + 1)), token);
        }
    }

    private async Task CaptureAsync(string outputPath, CancellationToken token)
    {
        // A RAW companion can arrive after the preceding JPEG has been saved.
        // Release host transfers from the previous shot before changing camera state.
        var active = camera!;
        await active.DrainEventsAsync(token);
        while (addedHandles.Reader.TryRead(out uint pendingHandle))
            await CompleteTransferAsync(active, pendingHandle, token);

        if (liveView)
        {
            await CancelAutofocusAsync(active, token);
            var stopResult = await RetryBusyAsync(active, active.StopLiveViewAsync, token);
            if (stopResult != EdsError.OK)
                throw new IOException($"FC.SDK gagal menghentikan live view sebelum memotret: {stopResult}.");
            liveView = false;
        }

        if (!captureToHost)
        {
            var saveToResult = await RetryBusyAsync(active, ct => active.SetSaveToAsync(EdsSaveTo.Host, ct), token);
            if (saveToResult != EdsError.OK)
                throw new IOException($"FC.SDK gagal mengatur tujuan simpan ke host: {saveToResult}.");
            Volatile.Write(ref captureToHost, true);
        }

        await active.DrainEventsAsync(token);
        while (addedHandles.Reader.TryRead(out uint pendingHandle))
            await CompleteTransferAsync(active, pendingHandle, token);

        // Never retry a shutter command: the body could already have exposed.
        var shootResult = await active.TakePictureAsync(token);
        if (shootResult != EdsError.OK)
            throw new IOException($"FC.SDK gagal mengambil foto: {shootResult}.");

        while (true)
        {
            uint handle = await addedHandles.Reader.ReadAsync(token);
            var (nameResult, fileName) = await active.GetObjectFileNameAsync(handle, token);
            bool isJpegName = nameResult == EdsError.OK &&
                !string.IsNullOrEmpty(fileName) &&
                (fileName.EndsWith(".jpg", StringComparison.OrdinalIgnoreCase) ||
                 fileName.EndsWith(".jpeg", StringComparison.OrdinalIgnoreCase));
            bool hasKnownNonJpegName = nameResult == EdsError.OK &&
                !string.IsNullOrWhiteSpace(fileName) &&
                !isJpegName;

            if (hasKnownNonJpegName)
            {
                await CompleteTransferAsync(active, handle, token);
                continue;
            }

            using var buffer = new MemoryStream();
            var downloadResult = await active.DownloadAsync(handle, buffer, token);
            if (downloadResult != EdsError.OK)
            {
                throw new IOException($"FC.SDK gagal mengunduh foto: {downloadResult}.");
            }

            await CompleteTransferAsync(active, handle, token);

            byte[] bytes = buffer.ToArray();
            if (bytes.Length > 2 && bytes[0] == 0xff && bytes[1] == 0xd8)
            {
                string? directory = Path.GetDirectoryName(outputPath);
                if (!string.IsNullOrEmpty(directory))
                    Directory.CreateDirectory(directory);
                await File.WriteAllBytesAsync(outputPath, bytes, token);
                return;
            }
        }
    }

    private static async Task CompleteTransferAsync(CanonCamera active, uint handle, CancellationToken token)
    {
        // FC.SDK also acknowledges orphaned host frames through TransferComplete on session close.
        var result = await RetryBusyAsync(active, ct => active.TransferCompleteAsync(handle, ct), token);
        if (result != EdsError.OK)
            throw new IOException($"FC.SDK gagal menyelesaikan transfer foto: {result}.");
    }

    private async Task CloseAsync()
    {
        if (camera is not { } active)
            return;
        camera = null;

        try
        {
            using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(3));
            await Task.Run(async () =>
            {
                try
                {
                    if (sessionOpen)
                    {
                        await active.StopEventPollingAsync();
                        try
                        {
                            if (liveView)
                            {
                                await CancelAutofocusAsync(active, timeout.Token);
                                await active.StopLiveViewAsync(timeout.Token);
                            }
                        }
                        finally
                        {
                            await active.CloseSessionAsync(timeout.Token);
                        }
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
