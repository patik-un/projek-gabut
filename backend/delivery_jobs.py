"""Durable folder creation and upload staging, retried by the upload worker."""
import hashlib
import json
import os
import sqlite3
import tempfile
import time
from contextlib import closing

import queue_db
from runtime_paths import get_backend_dir
from upload.upload_oauth import DriveUploadError, create_drive_folder, share_drive_file

PHOTOBOOTH_STRIP_DIR = os.path.join(get_backend_dir(__file__), 'photobooth_strips')
DEFAULT_DELIVERY_RETENTION_LIMIT = 10


def connection():
    queue_db.init_db()
    conn = sqlite3.connect(queue_db.DB_FILE, timeout=15)
    conn.row_factory = sqlite3.Row
    conn.execute('BEGIN IMMEDIATE')
    conn.execute('''CREATE TABLE IF NOT EXISTS delivery_jobs (
        id TEXT PRIMARY KEY, folder_name TEXT, parent_id TEXT, email TEXT,
        paths TEXT, folder TEXT, result TEXT, state TEXT DEFAULT 'pending',
        next_attempt REAL DEFAULT 0, last_error TEXT, local_removed INTEGER NOT NULL DEFAULT 0
    )''')
    if 'local_removed' not in {column['name'] for column in conn.execute('PRAGMA table_info(delivery_jobs)')}:
        conn.execute('ALTER TABLE delivery_jobs ADD COLUMN local_removed INTEGER NOT NULL DEFAULT 0')
    conn.execute('''CREATE TABLE IF NOT EXISTS photobooth_storage_settings (
        id INTEGER PRIMARY KEY CHECK (id = 1), keep_results INTEGER NOT NULL, folder_path TEXT
    )''')
    if 'folder_path' not in {column['name'] for column in conn.execute('PRAGMA table_info(photobooth_storage_settings)')}:
        conn.execute('ALTER TABLE photobooth_storage_settings ADD COLUMN folder_path TEXT')
    conn.commit()
    return conn


def is_photobooth_storage_path(path, folder=None):
    return not os.path.islink(path) and (
        os.path.normcase(os.path.realpath(os.path.dirname(path))) ==
        os.path.normcase(os.path.realpath(folder or PHOTOBOOTH_STRIP_DIR))
    )


def remove_local_files(paths):
    removed = True
    for path in paths:
        try:
            os.remove(path)
        except FileNotFoundError:
            pass
        except OSError as error:
            removed = False
            print(f'⚠️ Pembersihan penyimpanan Photobooth ditunda: {path} ({error})')
    return removed


def get_delivery_storage_settings(conn=None):
    if conn is None:
        with closing(connection()) as conn:
            return get_delivery_storage_settings(conn)
    row = conn.execute('SELECT keep_results, folder_path FROM photobooth_storage_settings WHERE id=1').fetchone()
    return dict(row) if row else {'keep_results': DEFAULT_DELIVERY_RETENTION_LIMIT, 'folder_path': None}


def set_delivery_storage_settings(limit, folder_path=None, *, require_folder=False):
    # Use the range that both SQLite and the admin UI can represent exactly.
    if type(limit) is not int or not 0 <= limit <= 2**53 - 1:
        raise ValueError('Masukkan jumlah hasil berupa bilangan bulat mulai dari 0.')
    if folder_path is not None:
        if not isinstance(folder_path, str) or not os.path.isabs(folder_path) or '\x00' in folder_path:
            raise ValueError('Pilih folder penyimpanan sementara yang valid.')
        folder_path = os.path.realpath(folder_path)
        try:
            with tempfile.TemporaryFile(dir=folder_path):
                pass
        except OSError as error:
            raise ValueError('Folder penyimpanan sementara harus tersedia dan dapat ditulis.') from error

    with closing(connection()) as conn, conn:
        conn.execute('BEGIN IMMEDIATE')
        current = get_delivery_storage_settings(conn)
        folder = folder_path if folder_path is not None else current['folder_path']
        if require_folder and not folder:
            raise ValueError('Pilih folder penyimpanan sementara sebelum mengatur jumlah hasil.')
        conn.execute('INSERT OR REPLACE INTO photobooth_storage_settings (id, keep_results, folder_path) VALUES (1, ?, ?)',
                     (limit, folder))
    return {'keep_results': limit, 'folder_path': folder}


def set_delivery_retention_limit(limit):
    set_delivery_storage_settings(limit)


def is_staged_delivery_file(queue_id, path):
    with closing(connection()) as conn:
        return conn.execute('''
            SELECT 1
            FROM delivery_jobs AS delivery, json_each(delivery.paths) AS file
            WHERE delivery.state='done' AND file.value=? AND ?=CASE
                WHEN file.key=0 THEN json_extract(delivery.result, '$.queue_id')
                ELSE json_extract(delivery.result, '$.gif_queue_ids[' || (file.key - 1) || ']')
            END
            LIMIT 1
        ''', (path, queue_id)).fetchone() is not None


def prune_uploaded_deliveries():
    with closing(connection()) as conn, conn:
        # Serialize with other workers, upload acknowledgements, and setting changes.
        conn.execute('BEGIN IMMEDIATE')
        settings = get_delivery_storage_settings(conn)
        limit = settings['keep_results']
        folder = settings['folder_path'] or PHOTOBOOTH_STRIP_DIR
        if not limit or queue_db.update_is_paused(conn):
            return
        # A delivery marked done has only been queued. Every file must have a Drive acknowledgement.
        results = conn.execute('''
            SELECT delivery.id, delivery.paths
            FROM delivery_jobs AS delivery
            WHERE delivery.state='done' AND delivery.local_removed=0
            AND NOT EXISTS (
                SELECT 1 FROM json_each(delivery.paths) AS file
                WHERE NOT EXISTS (
                    SELECT 1 FROM upload_history AS history
                    WHERE history.queue_id = CASE WHEN file.key=0 THEN json_extract(delivery.result, '$.queue_id')
                        ELSE json_extract(delivery.result, '$.gif_queue_ids[' || (file.key - 1) || ']') END
                    AND history.source='photobooth'
                    AND history.file_path=file.value
                    AND history.drive_folder_id=json_extract(delivery.result, '$.folder_id')
                    AND history.drive_file_id <> ''
                )
            )
            ORDER BY delivery.rowid DESC
        ''').fetchall()
        kept = 0
        for result in results:
            paths = json.loads(result['paths'])
            if not all(is_photobooth_storage_path(path, folder) for path in paths):
                continue
            if kept < limit and any(os.path.lexists(path) for path in paths):
                kept += 1
            elif remove_local_files(paths):
                conn.execute('UPDATE delivery_jobs SET local_removed=1 WHERE id=?', (result['id'],))


def stage_delivery(folder_name, parent_id, email, strip_path, attachment_paths):
    digests = []
    for path in [strip_path, *attachment_paths]:
        with open(path, 'rb') as file:
            digests.append(hashlib.sha256(file.read()).hexdigest())
    key = hashlib.sha256(json.dumps([folder_name, parent_id, email, digests]).encode()).hexdigest()
    with closing(connection()) as conn, conn:
        conn.execute('''INSERT OR IGNORE INTO delivery_jobs
            (id, folder_name, parent_id, email, paths) VALUES (?, ?, ?, ?, ?)''',
            (key, folder_name, parent_id, email, json.dumps([strip_path, *attachment_paths])))
    return key


def get_delivery_strip_path(job_id):
    with closing(connection()) as conn:
        row = conn.execute('SELECT paths FROM delivery_jobs WHERE id=?', (job_id,)).fetchone()
    return json.loads(row[0])[0] if row else None


def process_delivery(job_id, force=False, create_folder=None, share=None, enqueue=None):
    create_folder = create_folder or create_drive_folder
    share = share or share_drive_file
    enqueue = enqueue or queue_db.add_to_queue
    with closing(connection()) as conn, conn:
        conn.execute('BEGIN IMMEDIATE')
        row = conn.execute('SELECT * FROM delivery_jobs WHERE id=?', (job_id,)).fetchone()
        if row is None:
            raise ValueError('Delivery job tidak ditemukan')
        if row['state'] == 'done' or (row['state'] == 'failed' and not force):
            return json.loads(row['result'])
        if queue_db.update_is_paused(conn):
            return {'queued': True, 'delivery_id': job_id}
        if row['next_attempt'] > time.time() and (row['state'] == 'processing' or not force):
            return {'queued': True, 'delivery_id': job_id}
        conn.execute("UPDATE delivery_jobs SET state='processing', next_attempt=? WHERE id=?", (time.time() + 900, job_id))
    try:
        folder = json.loads(row['folder']) if row['folder'] else create_folder(row['folder_name'], parent_folder_id=row['parent_id'])
        # Persist folder identity before sharing or queueing files.
        with closing(connection()) as conn, conn:
            conn.execute('UPDATE delivery_jobs SET folder=? WHERE id=?', (json.dumps(folder), job_id))
        warning = None
        if row['email']:
            try:
                share(folder['id'], row['email'])
            except Exception as error:
                warning = str(error)
        paths = json.loads(row['paths'])
        ids = [enqueue(path, drive_folder_id=folder['id'], source='photobooth', status='staged') for path in paths]
        result = {'queued': False, 'delivery_id': job_id, 'folder_id': folder['id'],
                  'folder_url': folder.get('webViewLink'), 'shared_to': row['email'] if row['email'] and not warning else None,
                  'share_warning': warning, 'queue_id': ids[0], 'gif_queue_ids': ids[1:]}
        with closing(connection()) as conn, conn:
            conn.execute("UPDATE delivery_jobs SET state='done', result=?, last_error=NULL WHERE id=?", (json.dumps(result), job_id))
            # Release uploads only after the complete delivery plan is durable.
            conn.executemany("UPDATE queue SET status='pending' WHERE id=? AND status='staged'", [(item,) for item in ids])
        return result
    except Exception as error:
        permanent = isinstance(error, DriveUploadError) and not error.retryable
        result = {'queued': False, 'failed': True, 'delivery_id': job_id,
                  'message': f'Hasil tersimpan lokal. Pengiriman Drive gagal: {error}'} if permanent else None
        with closing(connection()) as conn, conn:
            conn.execute("UPDATE delivery_jobs SET state=?, next_attempt=?, last_error=?, result=? WHERE id=?",
                         ('failed' if permanent else 'pending', time.time() + 30, str(error),
                          json.dumps(result) if result else None, job_id))
        if permanent:
            return result
        return {'queued': True, 'delivery_id': job_id, 'message': 'Tersimpan lokal; pengiriman Drive akan dicoba ulang otomatis.'}


def process_pending_deliveries():
    with closing(connection()) as conn:
        row = conn.execute("SELECT id FROM delivery_jobs WHERE state IN ('pending', 'processing') AND next_attempt<=? ORDER BY next_attempt LIMIT 1", (time.time(),)).fetchone()
    if row:
        process_delivery(row['id'])


def delivery_status(job_id):
    with closing(connection()) as conn:
        row = conn.execute('SELECT state, result FROM delivery_jobs WHERE id=?', (job_id,)).fetchone()
    if row is None:
        return None
    return json.loads(row['result']) if row['state'] in ('done', 'failed') else {'queued': True, 'delivery_id': job_id}
