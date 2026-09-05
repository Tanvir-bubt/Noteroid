from flask import Flask
import os


def create_app():
    app = Flask(__name__)

    app.secret_key = os.environ['FLASK_SECRET_KEY']

    from .routes import (
        home_blueprint,
        api_blueprint,
        auth_blueprint,
    )

    app.register_blueprint(home_blueprint)
    app.register_blueprint(api_blueprint)
    app.register_blueprint( auth_blueprint)

    return app
