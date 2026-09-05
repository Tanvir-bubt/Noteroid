#!/bin/bash

set -e

printf '\033[94mStarting mongod.service\033[0m\n'

exit
sudo systemctl start mongod
sudo systemctl enable mongod
sudo systemctl status mongod

# Start Flask
echo "Starting Flask app \"Noteroid\" http://127.0.0.1:5000"
python3 main.py

