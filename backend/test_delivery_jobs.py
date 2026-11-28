import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch


class DeliveryJobsTest(unittest.TestCase):
    def test_permanent_drive_failure_is_reported_and_not_retried_by_worker(self):
        import queue_db
        import delivery_jobs as jobs
        from upload.upload_oauth import DriveUploadError
        with tempfile.TemporaryDirectory() as folder, patch.object(queue_db, 'DB_FILE', str(Path(folder, 'queue.db'))):
            photo = Path(folder, 'photo.jpg'); photo.write_bytes(b'photo')
            job = jobs.stage_delivery('job', 'missing-parent', '', str(photo), [])
            with patch.object(jobs, 'create_drive_folder', side_effect=DriveUploadError('Folder tujuan tidak ditemukan', retryable=False)):
                result = jobs.process_delivery(job)
            self.assertTrue(result.get('failed'))
            self.assertFalse(result['queued'])
            self.assertIn('Folder tujuan tidak ditemukan', jobs.delivery_status(job)['message'])
            self.assertTrue(photo.exists())
            with patch.object(jobs, 'create_drive_folder') as retry:
                jobs.process_pending_deliveries()
                self.assertEqual(jobs.process_delivery(job), result)
            retry.assert_not_called()

    def test_attachment_changes_create_a_distinct_delivery(self):
        import queue_db
        import delivery_jobs as jobs
        with tempfile.TemporaryDirectory() as folder, patch.object(queue_db, 'DB_FILE', str(Path(folder, 'queue.db'))):
            photo = Path(folder, 'photo.jpg'); photo.write_bytes(b'photo')
            gif = Path(folder, 'animation.gif'); gif.write_bytes(b'gif-v1')
            first = jobs.stage_delivery('job', 'parent', '', str(photo), [str(gif)])
            gif.write_bytes(b'gif-v2')
            second = jobs.stage_delivery('job', 'parent', '', str(photo), [str(gif)])
            self.assertNotEqual(first, second)

    def test_partial_enqueue_failure_does_not_release_files_to_upload_worker(self):
        import queue_db
        import delivery_jobs as jobs
        with tempfile.TemporaryDirectory() as folder, patch.object(queue_db, 'DB_FILE', str(Path(folder, 'queue.db'))):
            photo = Path(folder, 'photo.jpg'); photo.write_bytes(b'photo')
            gif = Path(folder, 'animation.gif'); gif.write_bytes(b'gif')
            job = jobs.stage_delivery('job', 'parent', '', str(photo), [str(gif)])
            enqueue = queue_db.add_to_queue
            count = 0
            def fail_attachment(path, **kwargs):
                nonlocal count
                count += 1
                if count == 2:
                    raise RuntimeError('interrupted')
                return enqueue(path, **kwargs)
            with patch.object(jobs, 'create_drive_folder', return_value={'id':'folder-id'}):
                self.assertTrue(jobs.process_delivery(job, enqueue=fail_attachment)['queued'])
            self.assertIsNone(queue_db.get_next())
            self.assertTrue(photo.exists())
            with patch.object(jobs, 'create_drive_folder') as create_again:
                self.assertFalse(jobs.process_delivery(job, force=True)['queued'])
            create_again.assert_not_called()
            self.assertIsNotNone(queue_db.get_next())

    def test_offline_delivery_survives_restart_and_keeps_folder_for_retry(self):
        import queue_db
        import delivery_jobs as jobs
        with tempfile.TemporaryDirectory() as folder, patch.object(queue_db, 'DB_FILE', str(Path(folder, 'queue.db'))):
            photo = Path(folder, 'photo.jpg'); photo.write_bytes(b'photo')
            job = jobs.stage_delivery('job', 'parent', '', str(photo), [])
            with patch.object(jobs, 'create_drive_folder', side_effect=OSError('offline')):
                result = jobs.process_delivery(job)
            self.assertTrue(result['queued'])
            self.assertTrue(photo.exists())
            with patch.object(jobs, 'create_drive_folder', return_value={'id':'folder-id'}) as create:
                result = jobs.process_delivery(job, force=True)
            self.assertFalse(result['queued'])
            self.assertEqual(result['folder_id'], 'folder-id')
            self.assertIsNotNone(queue_db.get_next())
            with patch.object(jobs, 'create_drive_folder') as create_again:
                self.assertEqual(jobs.process_delivery(job), result)
            create_again.assert_not_called()


class DeliveryRetentionTest(unittest.TestCase):
    def setUp(self):
        import delivery_jobs
        import queue_db

        folder = self.enterContext(tempfile.TemporaryDirectory())
        self.directory = Path(folder)
        self.strips = self.directory / 'photobooth_strips'
        self.strips.mkdir()
        self.enterContext(patch.object(queue_db, 'DB_FILE', str(self.directory / 'queue.db')))
        self.enterContext(patch.object(delivery_jobs, 'PHOTOBOOTH_STRIP_DIR', str(self.strips)))
        self.jobs = delivery_jobs
        self.queue = queue_db

    def stage(self, number, gif_count=0):
        strip = self.strips / f'strip-{number}.jpg'
        strip.write_bytes(b'photo')
        attachments = [self.strips / f'animation-{number}-{index}.gif' for index in range(gif_count)]
        for attachment in attachments:
            attachment.write_bytes(b'gif')
        job_id = self.jobs.stage_delivery(f'job-{number}', 'parent', '', str(strip), [str(path) for path in attachments])
        result = self.jobs.process_delivery(job_id, create_folder=lambda name, **_: {'id': name})
        return [(strip, result['queue_id']), *zip(attachments, result['gif_queue_ids'])]

    def upload(self, file):
        path, queue_id = file
        self.queue.complete_uploaded_job(queue_id, str(path), f'drive-{queue_id}')

    def test_default_limit_keeps_ten_newest_uploaded_results(self):
        sessions = [self.stage(number) for number in range(11)]
        for (file,) in sessions[:10]:
            self.upload(file)
        self.assertTrue(sessions[0][0][0].exists())

        self.upload(sessions[10][0])
        self.jobs.prune_uploaded_deliveries()
        self.assertEqual(sorted(self.strips.iterdir()), sorted(session[0][0] for session in sessions[1:]))

    def test_pending_or_failed_gif_protects_the_whole_session(self):
        self.jobs.set_delivery_retention_limit(1)
        old_strip, old_gif = self.stage(1, gif_count=1)
        (new_strip,) = self.stage(2)
        self.upload(old_strip)
        self.queue.increase_retry(old_gif[1], 1, force_failed=True)
        self.upload(new_strip)
        self.jobs.prune_uploaded_deliveries()
        self.assertEqual(set(self.strips.iterdir()), {old_strip[0], old_gif[0], new_strip[0]})

        self.queue.retry_failed_queue('photobooth')
        self.upload(old_gif)
        self.jobs.prune_uploaded_deliveries()
        self.assertEqual(list(self.strips.iterdir()), [new_strip[0]])

    def test_equally_encoded_gifs_require_separate_uploads(self):
        self.jobs.set_delivery_retention_limit(1)
        strip, first_gif, second_gif = self.stage(1, gif_count=2)
        (new_strip,) = self.stage(2)
        self.assertNotEqual(first_gif[1], second_gif[1])
        for file in (strip, first_gif, new_strip):
            self.upload(file)
        self.jobs.prune_uploaded_deliveries()
        self.assertTrue(second_gif[0].exists())

        self.upload(second_gif)
        self.jobs.prune_uploaded_deliveries()
        self.assertEqual(list(self.strips.iterdir()), [new_strip[0]])

    def test_lowering_the_saved_limit_prunes_results_and_zero_disables_cleanup(self):
        self.jobs.set_delivery_retention_limit(0)
        (old_file,), (new_file,) = self.stage(1), self.stage(2)
        for file in (old_file, new_file):
            self.upload(file)
        self.jobs.prune_uploaded_deliveries()
        self.assertEqual(set(self.strips.iterdir()), {old_file[0], new_file[0]})

        self.jobs.set_delivery_retention_limit(1)
        self.jobs.prune_uploaded_deliveries()
        self.assertEqual(list(self.strips.iterdir()), [new_file[0]])

    def test_locked_file_is_retried_without_touching_a_print_copy(self):
        self.jobs.set_delivery_retention_limit(1)
        (old_file,), (new_file,) = self.stage(1), self.stage(2)
        for file in (old_file, new_file):
            self.upload(file)
        print_copy = self.strips / 'print-copy.jpg'
        print_copy.write_bytes(b'print')
        with patch.object(self.jobs.os, 'remove', side_effect=PermissionError('locked')):
            self.jobs.prune_uploaded_deliveries()
        self.assertTrue(old_file[0].exists())

        self.jobs.prune_uploaded_deliveries()
        self.assertEqual(set(self.strips.iterdir()), {new_file[0], print_copy})
