import secrets
import string

from flask import Blueprint, redirect, render_template


home = Blueprint('home', __name__)


def generate_note_url(length=8):
    """Generate a short URL-safe note identifier."""
    alphabet = string.ascii_letters + string.digits

    return ''.join(secrets.choice(alphabet) for _ in range(length))


# @home.route('/')
# def init():
#     """
#     Open a brand-new note immediately.
#
#     The note itself is not persisted until the user saves something.
#     """
#     note_url = generate_note_url()
#
#     return redirect(f'/notes/{note_url}')


@home.route('/notes/<url>')
def note(url):
    """
    Open a note editor.

    The frontend will ask the API whether the note exists.
    A nonexistent note is intentionally valid and becomes a blank editor.
    """
    return render_template( 'index.html', note_url=url,)


@home.route('/share/<token>')
def shared_note(token):
    """
    Open a shared note.

    The frontend resolves the token through the API and determines
    whether the note is read-only or editable.
    """
    return render_template(
        'index.html',
        share_token=token,
    )


@home.route('/')
@home.route('/home/')
def index():
    return render_template('index.html')
