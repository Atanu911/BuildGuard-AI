FROM python:3.11-slim

WORKDIR /app

# Install system dependencies including Open3D and COLMAP requirements
RUN apt-get update && apt-get install -y --no-install-recommends \
    build-essential \
    cmake \
    libgl1-mesa-glx \
    libglib2.0-0 \
    libsm6 \
    libxext6 \
    libxrender-dev \
    libgomp1 \
    wget \
    git \
    && rm -rf /var/lib/apt/lists/*

# Install COLMAP from source (for photogrammetry)
RUN cd /tmp && \
    git clone https://github.com/colmap/colmap.git && \
    cd colmap && \
    mkdir build && cd build && \
    cmake .. -DCMAKE_BUILD_TYPE=Release -DGUI_ENABLED=OFF && \
    make -j$(nproc) && \
    make install && \
    cd / && rm -rf /tmp/colmap

# Install Python dependencies
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Copy application code
COPY . .

# Create storage directories
RUN mkdir -p storage/bim storage/scans storage/processed storage/defects storage/photogrammetry outputs

EXPOSE 8000

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]

