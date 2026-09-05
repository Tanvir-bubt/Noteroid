from bson import ObjectId
from flask import Blueprint, jsonify, request, session
from pymongo.errors import PyMongoError

from app.note_db.users import get_user_info

from ..note_db import notes, share

api = Blueprint('api', __name__, url_prefix='/api')

# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------


def get_current_user():
    """
    Return the current user's identity.

    Authenticated:
        ObjectId

    Guest:
        "guest"
    """
    user_id = session.get('user_id')

    if not user_id:
        return 'guest'

    try:
        return ObjectId(user_id)
    except Exception:
        session.pop('user_id', None)
        return 'guest'


def get_json():
    """Return the request JSON body or an empty dictionary."""
    return request.get_json(silent=True) or {}


def serialize_note(
    note,
):  # NOTE: check if it's been used anywhere that needs to serialize note_id
    if not note:
        return None

    return {
        # 'id': str(note['_id']),
        'url': note['url'],
        'title': note.get('title', ''),
        'content': note.get('content', ''),
        'pin': note.get('pin', False),
        'tags': note.get('tags', []),
        'created_at': (
            note.get('created_at').isoformat() if note.get('created_at') else None
        ),
        'updated_at': (
            note.get('updated_at').isoformat() if note.get('updated_at') else None
        ),
    }


def note_response(note):
    return jsonify(
        {
            'note': serialize_note(note),
            'exists': serialize_note(note) is not None,
        }
    )


# ---------------------------------------------------------------------------
# Notes
# ---------------------------------------------------------------------------


@api.get('/user-info')
def user_info():
    user = get_user_info(get_current_user())

    if user is None:
        return {'error': 'User not found.'}, 404

    return user, 200


@api.get('/notes')
def user_notes():
    user_id = get_current_user()

    if user_id == 'guest':
        return jsonify(
            {
                'guest': True,
                'notes': [],
            }
        ), 200

    try:
        user_notes = notes.get_notes(user_id)

        return jsonify(
            {
                'guest': False,
                'notes': [
                    {
                        'title': note.get('title', ''),
                        'url': note['url'],
                        'pin': note.get('pin', False),
                        'tags': note.get('tags', []),
                        'updated_at': (
                            note.get('updated_at').isoformat()
                            if note.get('updated_at')
                            else None
                        ),
                    }
                    for note in user_notes
                ],
            }
        )

    except ValueError as error:
        return jsonify({'error': str(error)}), 400

    except PyMongoError:
        return jsonify({'error': 'Database error.'}), 500


@api.get('/notes/')
def get_recent_note():
    """Return the authenticated user's most recently updated note."""

    user_id = get_current_user()
    if user_id == 'guest':
        return jsonify(
            {
                'note': None,
                'exists': False,
            }
        )

    try:
        note = notes.get_latest_note(user_id)
        return jsonify(
            {
                'note': serialize_note(note),
                'exists': serialize_note(note) is not None,
            }
        )

    except ValueError as error:
        print('api.py    [115]:   ', error)
        return jsonify({'error': str(error)}), 400

    except PyMongoError:
        return jsonify({'error': 'Database error.'}), 500


@api.get('/notes/<url>')
def get_note(url):
    """Load a note belonging to the current user/guest namespace."""

    user_id = get_current_user()

    try:
        note = notes.get_note(user_id, url)

        return note_response(note)

    except ValueError as error:
        return jsonify({'error': str(error)}), 400

    except PyMongoError:
        return jsonify({'error': 'Database error.'}), 500


@api.post('/notes/<url>')
def save_note(url):
    """
    Create or update a note.

    If the note does not exist, create it.
    If it exists, update it.
    """

    user_id = get_current_user()
    data = get_json()

    print('Inside save_note()')
    print('UID:', user_id)
    print('data:', data)

    allowed_fields = {
        'title',
        'pin',
        'tags',
        'content',
    }

    note_data = {key: value for key, value in data.items() if key in allowed_fields}

    try:
        existing_note = notes.get_note(user_id, url)

        if existing_note is None:
            note_id = notes.create_note(
                user_id,
                url,
                content=note_data.get('content', ''),
                title=note_data.get('title', ''),
                pin=note_data.get('pin', False),
                tags=note_data.get('tags'),
            )

            note = notes.get_note(user_id, url)

            return jsonify(
                {
                    'note': serialize_note(note),
                    'created': True,
                }
            ), 201

        notes.update_note(user_id, url, note_data)

        note = notes.get_note(user_id, url)

        return jsonify(
            {
                'note': serialize_note(note),
                'created': False,
            }
        )

    except ValueError as error:
        return jsonify({'error': str(error)}), 400

    except PyMongoError:
        return jsonify({'error': 'Database error.'}), 500


@api.delete('/notes/<url>')
def delete_note(url):
    """Delete a note and invalidate all of its share."""

    user_id = get_current_user()
    try:
        note = notes.get_note(user_id, url)
        if note is None:
            return jsonify({'error': 'Note not found.'}), 404
        note_id = note['_id']
        deleted = notes.delete_note(
            user_id,
            url,
        )
        if not deleted:
            return jsonify({'error': 'Note not found.'}), 404
        share.delete_note_shares(note_id)
        return jsonify(
            {
                'deleted': True,
            }
        )

    except ValueError as error:
        return jsonify({'error': str(error)}), 400
    except PyMongoError:
        return jsonify({'error': 'Database error.'}), 500


# ---------------------------------------------------------------------------
# Shares
# ---------------------------------------------------------------------------


@api.post('/shares/<url>')
def create_share(url):
    """Create a share for a note owned by the authenticated user."""

    user_id = get_current_user()

    if user_id == 'guest':
        return jsonify({'error': 'Guests cannot create share.'}), 401

    data = get_json()
    note_id = data.get('note_id')
    permission = data.get('permission', ['r'])

    try:
        if not isinstance(note_id, str):
            raise ValueError('Invalid note_id.')

        try:
            note_id = ObjectId(note_id)
        except Exception:
            raise ValueError('Invalid note_id.')

        note = notes.get_note_by_id(note_id)

        if note is None:
            return jsonify({'error': 'Note not found.'}), 404

        if note.get('user') != user_id:
            return jsonify({'error': 'You do not own this note.'}), 403

        shares = share.create_share(
            note_id,
            permission,
        )

        return jsonify(
            {
                'share': shares,
            }
        ), 201

    except ValueError as error:
        return jsonify({'error': str(error)}), 400

    except PyMongoError:
        return jsonify({'error': 'Database error.'}), 500


@api.get('/shares/<token>')
def get_shared_note(token):
    """Resolve a share token and return the shared note."""

    try:
        shares = share.resolve_share(token)

        if shares is None:
            return jsonify({'error': 'Share not found.'}), 404

        note = notes.get_note_by_id(shares['note_id'])

        if note is None:
            return jsonify({'error': 'Note not found.'}), 404

        return jsonify(
            {
                'note': serialize_note(note),
                'share': share,
            }
        )

    except ValueError as error:
        return jsonify({'error': str(error)}), 400

    except PyMongoError:
        return jsonify({'error': 'Database error.'}), 500


@api.post('/shares/<token>')
def update_shared_note(token):
    """Update a note through a share with write permission."""

    try:
        shares = share.resolve_share(token)

        if shares is None:
            return jsonify({'error': 'Share not found.'}), 404

        if 'w' not in shares['permission']:
            return jsonify({'error': 'This share is read-only.'}), 403

        note = notes.get_note_by_id(shares['note_id'])

        if note is None:
            return jsonify({'error': 'Note not found.'}), 404

        data = get_json()

        allowed_fields = {
            'title',
            'pin',
            'tags',
            'content',
        }

        note_data = {key: value for key, value in data.items() if key in allowed_fields}

        notes.update_note_by_id(
            shares['note_id'],
            note_data,
        )

        note = notes.get_note_by_id(shares['note_id'])

        return jsonify(
            {
                'note': serialize_note(note),
            }
        )

    except ValueError as error:
        return jsonify({'error': str(error)}), 400

    except PyMongoError:
        return jsonify({'error': 'Database error.'}), 500


@api.delete('/shares/<token>')
def revoke_share(token):
    """Revoke a share owned by the current authenticated user."""

    user_id = get_current_user()

    if user_id == 'guest':
        return jsonify({'error': 'Authentication required.'}), 401

    try:
        shares = share.resolve_share(token)

        if shares is None:
            return jsonify({'error': 'Share not found.'}), 404

        note = notes.get_note_by_id(shares['note_id'])

        if note is None:
            return jsonify({'error': 'Note not found.'}), 404

        if note.get('user') != user_id:
            return jsonify({'error': 'You do not own this share.'}), 403

        revoked = share.revoke_share(token)

        if not revoked:
            return jsonify({'error': 'Share not found.'}), 404

        return jsonify(
            {
                'revoked': True,
            }
        )

    except ValueError as error:
        return jsonify({'error': str(error)}), 400

    except PyMongoError:
        return jsonify({'error': 'Database error.'}), 500


@api.get('/notes/<note_id>/shares')
def get_note_shares(note_id):
    """Return all shares belonging to a note owned by the current user."""

    user_id = get_current_user()

    if user_id == 'guest':
        return jsonify({'error': 'Authentication required.'}), 401

    try:
        try:
            note_id = ObjectId(note_id)
        except Exception:
            raise ValueError('Invalid note_id.')

        note = notes.get_note_by_id(note_id)

        if note is None:
            return jsonify({'error': 'Note not found.'}), 404

        if note.get('user') != user_id:
            return jsonify({'error': 'You do not own this note.'}), 403

        note_shares = share.get_note_shares(note_id)

        return jsonify(
            {
                'shares': note_shares,
            }
        )

    except ValueError as error:
        return jsonify({'error': str(error)}), 400

    except PyMongoError:
        return jsonify({'error': 'Database error.'}), 500
