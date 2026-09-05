from bson import ObjectId
from flask import Blueprint, jsonify, request, session
from werkzeug.security import check_password_hash, generate_password_hash

from ..note_db.users import (
    create_user,
    get_user_for_auth,
    get_user_info,
    update_user,
)

auth = Blueprint('auth', __name__, url_prefix='/auth')


@auth.post('/register')
def register():
    data = request.get_json(silent=True) or {}

    username = data.get('username')
    email = data.get('email')
    password = data.get('password')
    if not username or not email or not password:
        return jsonify({'error': 'Username, email, and password are required.'}), 400

    try:
        if get_user_for_auth(email) is not None:
            return jsonify({'error': 'A user with this email already exists.'}), 409
        password_hash = generate_password_hash(password)
        user_id = create_user(
            username=username,
            email=email,
            password_hash=password_hash,
            theme=data.get('theme', 'dark'),
            bio=data.get('bio', ''),
            font_size=data.get('font_size', '15px'),
        )
        session['user_id'] = str(user_id)
        return jsonify(
            {
                'message': 'Registration successful.',
                'user': get_user_info(user_id),
            }
        ), 201

    except ValueError as e:
        return jsonify({'error': str(e)}), 400


@auth.post('/login')
def login():
    data = request.get_json(silent=True) or {}
    email = data.get('email')
    password = data.get('password')
    if not email or not password:
        return jsonify({'error': 'Email and password are required.'}), 400

    try:
        user = get_user_for_auth(email)
        if user is None or not check_password_hash(user['password_hash'], password):
            return jsonify({'error': 'Invalid email or password.'}), 401
        session['user_id'] = str(user['_id'])
        return jsonify(
            {
                'message': 'Login successful.',
                'user': get_user_info(user['_id']),
            }
        ), 200
    except ValueError as e:
        return jsonify({'error': str(e)}), 400


@auth.post('/logout')
def logout():
    session.pop('user_id', None)
    return jsonify({'message': 'Logout successful.'}), 200


@auth.route('/me', methods=['GET'])
def current_user():
    user_id = session.get('user_id')
    if user_id is None:
        return jsonify(
            {
                'user': None,
                'guest': True,
            }
        ), 200
    try:
        user_id = ObjectId(user_id)
    except Exception:
        session.pop('user_id', None)
        return jsonify(
            {
                'user': None,
                'guest': True,
            }
        ), 200
    user = get_user_info(user_id)
    if user is None:
        session.pop('user_id', None)
        return jsonify(
            {
                'user': None,
                'guest': True,
            }
        ), 200
    return jsonify(
        {
            'user': user,
            'guest': False,
        }
    ), 200


@auth.post('/update/')
def update_current_user():
    user_id = session.get('user_id')

    if user_id is None:
        return jsonify({
            'error': 'Authentication required.'
        }), 401

    try:
        user_id = ObjectId(user_id)

    except Exception:
        session.pop('user_id', None)

        return jsonify({
            'error': 'Invalid user session.'
        }), 401

    data = request.get_json(silent=True) or {}

    if not isinstance(data, dict) or not data:
        return jsonify({
            'error': 'No update data provided.'
        }), 400

    # Never accept a plaintext password as password_hash.
    # If the client sends password_hash, treat it as the new plaintext password
    # and hash it here before passing it to update_user().
    if data.get('password_hash'):
        data['password_hash'] = generate_password_hash(
            data['password_hash']
        )

    try:
        updated = update_user(
            user_id,
            data
        )

        if updated == 0:
            return jsonify({
                'error': 'No valid fields to update.'
            }), 400

        user = get_user_info(
            user_id
        )

        if user is None:
            session.pop('user_id', None)

            return jsonify({
                'error': 'User not found.'
            }), 404

        return jsonify({
            'message': 'User updated successfully.',
            'user': user,
        }), 200

    except ValueError as e:
        return jsonify({
            'error': str(e)
        }), 400
