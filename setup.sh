#!/bin/env bash

echo "INSTALL MONGODB ON YOUR SYSTEM FIRST."
# ./mongodb-fedora-installation.sh

# Go to the directory containing this script
cd "$(dirname "$0")"

# Create virtual environment if it doesn't exist
if [ ! -d "venv" ]; then
    echo "Creating virtual environment..."
    python3 -m venv venv
fi

# Activate virtual environment
source venv/bin/activate

# Install dependencies
if [ -f "requirements.txt" ]; then
    echo "Installing dependencies..."
    python -m pip install -r requirements.txt
fi


