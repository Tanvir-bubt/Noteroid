from .home import home as home_blueprint
from .api import api as api_blueprint
from .auth import auth as auth_blueprint

__all__ = [
    'home_blueprint',
    'api_blueprint',
    'auth_blueprint',
]
