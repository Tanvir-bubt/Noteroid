from pymongo import MongoClient


class BaseDB:
    """Thin wrapper around PyMongo CRUD operations."""

    def __init__(self, uri, db_name):
        self.client = MongoClient(uri)
        self.db = self.client[db_name]

    def create(self, collection_name, data):
        result = self.db[collection_name].insert_one(data)
        return result.inserted_id

    def read_many(self, collection_name, query=None, sort=None):
        cursor = self.db[collection_name].find(query or {})

        if sort:
            cursor = cursor.sort(sort)

        return list(cursor)

    def read_one(self, collection_name, query, sort=None):
        return self.db[collection_name].find_one(query, sort=sort)

    def update(self, collection_name, query, data):
        result = self.db[collection_name].update_many(query, {'$set': data})
        return result.modified_count

    def delete(self, collection_name, query):
        result = self.db[collection_name].delete_one(query)
        return result.deleted_count

    def delete_many(self, collection_name, query):
        result = self.db[collection_name].delete_many(query)
        return result.deleted_count

    def close(self):
        self.client.close()
