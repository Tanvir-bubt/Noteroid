import re


NOTE_URL_PATTERN = re.compile(r"^[A-Za-z0-9_-]+$")


def validate_string(value, *, field_name="value", max_length=255):
    """
    Validate a general-purpose string.

    Returns:
        str: Stripped string.

    Raises:
        ValueError: If the value is not a valid string.
    """
    if not isinstance(value, str):
        raise ValueError(f"{field_name} must be a string.")

    value = value.strip()

    if not value:
        raise ValueError(f"{field_name} cannot be empty.")

    if len(value) > max_length:
        raise ValueError(
            f"{field_name} must be at most {max_length} characters."
        )

    return value


def validate_note_url(url):
    """
    Validate a user-facing note URL.

    Allowed characters:
        - A-Z
        - a-z
        - 0-9
        - _
        - -

    Examples:
        my-note
        project_123
        hello-world
    """
    url = validate_string(
        url,
        field_name="url",
        max_length=100
    )

    if not NOTE_URL_PATTERN.fullmatch(url):
        raise ValueError(
            "Invalid URL. Only letters, numbers, '_' and '-' are allowed."
        )

    return url


def validate_note_content(content, *, max_length=1_000_000):
    """
    Validate note content.

    Content is intentionally NOT HTML-escaped here.
    It should be stored exactly as provided and escaped
    when rendered into HTML.
    """
    if not isinstance(content, str):
        raise ValueError("content must be a string.")

    if len(content) > max_length:
        raise ValueError(
            f"content must be at most {max_length} characters."
        )

    return content

