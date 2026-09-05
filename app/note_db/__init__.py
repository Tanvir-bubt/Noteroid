import os

from dotenv import load_dotenv
from .base import BaseDB


MONGO_URI = os.environ['MONGO_URI']
MONGO_DB_NAME = os.environ['MONGO_DB_NAME']

db = BaseDB(MONGO_URI, MONGO_DB_NAME)
