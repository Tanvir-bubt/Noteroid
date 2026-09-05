import secrets
from datetime import datetime, UTC

from bson import ObjectId

from . import db


col = 'share'


def log(n, m):
    print(f'share.py  [{n}]: {m}')


def create_share(note_id, permission):
    """
    Create a share link for an existing note.

    permission must contain one or both of:
        "r" - read
        "w" - write
    """
    if not isinstance(note_id, ObjectId):
        log(19, 'Invalid note_id.')
        raise ValueError('Invalid note_id.')

    if not isinstance(permission, list):
        log(23, 'permission must be a list.')
        raise ValueError('permission must be a list.')

    allowed_permissions = {'r', 'w'}

    if not permission:
        log(26, 'At least one permission is required.')
        raise ValueError('At least one permission is required.')

    if any(perm not in allowed_permissions for perm in permission):
        log(33, 'Invalid permission.')
        raise ValueError('Invalid permission.')

    permission = list(set(permission))

    token = secrets.token_urlsafe(16)

    share = {
        'note_id': note_id,
        'token': token,
        'permission': permission,
        'created_at': datetime.now(UTC),
    }

    share_id = db.create(col, share)

    return {
        '_id': share_id,
        'token': token,
        'permission': permission,
    }


def resolve_share(token):
    """
    Resolve a share token to its note and permissions.
    """
    if not isinstance(token, str) or not token:
        raise ValueError('Invalid share token.')

    return db.read_one(col, {'token': token})


def get_note_shares(note_id):
    """
    Return all share links belonging to a note.
    """
    if not isinstance(note_id, ObjectId):
        raise ValueError('Invalid note_id.')

    return db.read_many(col, {'note_id': note_id})


def revoke_share(token):
    """
    Delete a share link.

    Ownership/authorization is handled by the caller.
    """
    if not isinstance(token, str) or not token:
        raise ValueError('Invalid share token.')

    return db.delete(col, {'token': token})


def delete_note_shares(note_id):
    """
    Delete all shares associated with a note.

    Authorization is handled by the caller.
    """
    if not isinstance(note_id, ObjectId):
        raise ValueError('Invalid note_id.')

    return db.delete_many( col, { 'note_id': note_id, },)
