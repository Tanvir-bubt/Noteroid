from datetime import UTC, datetime, timedelta

from bson import ObjectId

from . import db
from .validation import validate_note_content, validate_note_url

col = 'notes'


def create_note(user_id, url, content='', title='', pin=False, tags=None):
    """
    Create a note and return its inserted ObjectId.
    """
    if not isinstance(user_id, ObjectId) and user_id != 'guest':
        print('\033[91mnotes.py    [14]:   Invalid user_id\033[0m')
        raise ValueError('Invalid user_id.')

    url = validate_note_url(url)
    content = validate_note_content(content)

    if not isinstance(title, str):
        print('\033[91mnotes.py    [22]:   title must be a string.\033[0m')
        raise ValueError('title must be a string.')

    if len(title) > 255:
        print('\033[91mnotes.py    [26]:   title must be at most 255 characters.\033[0m')
        raise ValueError('title must be at most 255 characters.')

    if not isinstance(pin, bool):
        print('\033[91mnotes.py    [30]:   pin must be a boolean.\033[0m')
        raise ValueError('pin must be a boolean.')

    if tags is None:
        tags = []

    if not isinstance(tags, list):
        print('\033[91mnotes.py    [37]:   tags must be a list.\033[0m')
        raise ValueError('tags must be a list.')

    for tag in tags:
        if not isinstance(tag, str):
            print('\033[91mnotes.py    [41]:   Each tag must be a string.\033[0m')
            raise ValueError('Each tag must be a string.')

    now = datetime.now(UTC)

    note = {
        'user': user_id,
        'url': url,
        'title': title.strip(),
        'pin': pin,
        'tags': tags,
        'content': content,
        'created_at': now,
        'updated_at': now,
    }

    return db.create(col, data=note)


def get_note(user_id, url):
    """
    Retrieve a note belonging to the supplied user.

    user_id may be:
        - ObjectId for an authenticated user
        - "guest" for unauthenticated users
    """
    if not isinstance(user_id, ObjectId) and user_id != 'guest':
        print('\033[91mnotes.py[70]:   Invalid user_id\033[0m')
        raise ValueError('Invalid user_id.')

    url = validate_note_url(url)

    return db.read_one(
        col,
        {
            'user': user_id,
            'url': url,
        },
    )


def get_note_by_id(note_id):
    if not isinstance(note_id, ObjectId):
        raise ValueError('Invalid note_id.')

    return db.read_one('notes', {'_id': note_id})


def get_notes(user_id):
    """Return all notes belonging to a user."""

    if not isinstance(user_id, ObjectId) and user_id != 'guest':
        raise ValueError('Invalid user_id.')

    return db.read_many(col, query={'user': user_id})


def get_latest_note(user_id):
    """Return the user's most recently updated note."""

    if not isinstance(user_id, ObjectId):
        raise ValueError('Invalid user_id.')

    return db.read_one(
        col,
        query={'user': user_id},
        sort=[('updated_at', -1)],
    )


def update_note_by_id(note_id, data):
    if not isinstance(note_id, ObjectId):
        print('\033[91mnotes.py[104]:   Invalid note_id.\033[0m')
        raise ValueError('Invalid note_id.')

    allowed_fields = {
        'title',
        'pin',
        'tags',
        'content',
    }

    updates = {key: value for key, value in data.items() if key in allowed_fields}

    if 'title' in updates:
        if not isinstance(updates['title'], str):
            raise ValueError('title must be a string.')

        if len(updates['title']) > 255:
            raise ValueError('title must be at most 255 characters.')

        updates['title'] = updates['title'].strip()

    if 'content' in updates:
        updates['content'] = validate_note_content(updates['content'])

    if 'pin' in updates:
        if not isinstance(updates['pin'], bool):
            raise ValueError('pin must be a boolean.')

    if 'tags' in updates:
        if not isinstance(updates['tags'], list):
            raise ValueError('tags must be a list.')

        for tag in updates['tags']:
            if not isinstance(tag, str):
                raise ValueError('Each tag must be a string.')

    if not updates:
        return 0

    updates['updated_at'] = datetime.now(UTC)

    return db.update('notes', {'_id': note_id}, updates)


def update_note(user_id, url, data):
    """
    Update an existing note.

    Ownership/permission checks are handled by the caller.
    """
    if not isinstance(user_id, ObjectId) and user_id != 'guest':
        print('\033[91mnotes.py[156]:   Invalid user_id\033[0m')
        raise ValueError('Invalid user_id.')

    url = validate_note_url(url)

    allowed_fields = {
        'title',
        'pin',
        'tags',
        'content',
    }

    updates = {key: value for key, value in data.items() if key in allowed_fields}

    if 'title' in updates:
        if not isinstance(updates['title'], str):
            print('\033[91mnotes.py[156]:   Invalid user_id\033[0m')
            raise ValueError('title must be a string.')

        if len(updates['title']) > 255:
            print('\033[91mnotes.py[156]:   Invalid user_id\033[0m')
            raise ValueError('title must be at most 255 characters.')

        updates['title'] = updates['title'].strip()

    if 'content' in updates:
        updates['content'] = validate_note_content(updates['content'])

    if 'pin' in updates:
        if not isinstance(updates['pin'], bool):
            print('\033[91mnotes.py[156]:   Invalid user_id\033[0m')
            raise ValueError('pin must be a boolean.')

    if 'tags' in updates:
        if not isinstance(updates['tags'], list):
            print('\033[91mnotes.py[156]:   Invalid user_id\033[0m')
            raise ValueError('tags must be a list.')

        for tag in updates['tags']:
            if not isinstance(tag, str):
                print('\033[91mnotes.py[156]:   Invalid user_id\033[0m')
                raise ValueError('Each tag must be a string.')

    if not updates:
        return 0

    updates['updated_at'] = datetime.now(UTC)

    return db.update(
        col,
        query={
            'user': user_id,
            'url': url,
        },
        data=updates,
    )


def delete_note(user_id, url):
    """
    Delete a note belonging to the supplied user.
    """
    if not isinstance(user_id, ObjectId) and user_id != 'guest':
        print('\033[91mnotes.py[10]:   Invalid user_id\033[0m')
        raise ValueError('Invalid user_id.')

    url = validate_note_url(url)

    return db.delete(
        col,
        {
            'user': user_id,
            'url': url,
        },
    )


def delete_expired_guest_notes(expiry_days=7, inactivity_minutes=10):
    now = datetime.now(UTC)

    creation_cutoff = now - timedelta(days=expiry_days)
    activity_cutoff = now - timedelta(minutes=inactivity_minutes)

    query = {
        'user': 'guest',
        'created_at': {'$lt': creation_cutoff},
        'updated_at': {'$lt': activity_cutoff},
    }

    return db.delete_many(col, query)
