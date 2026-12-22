FROM rhasspy/wyoming-whisper:3.13.0 AS whisper
RUN .venv/bin/pip install --only-binary=:all: --no-cache-dir --no-deps \
    nvidia-cublas-cu12==12.9.3.13 nvidia-cuda-runtime-cu12==12.9.79 \
    nvidia-cudnn-cu12==9.29.0.40 \
    && find /usr/src/.venv -path '*/nvidia/*/lib' -type d > /etc/ld.so.conf.d/speech.conf \
    && ldconfig

FROM rhasspy/wyoming-piper:2.5.7 AS piper
# Both ONNX packages own the same Python module. Install only one.
RUN .venv/bin/pip uninstall -y onnxruntime \
    && .venv/bin/pip install --only-binary=:all: --no-cache-dir --no-deps \
    onnxruntime-gpu==1.32.0 nvidia-cublas==13.11.0.59 \
    nvidia-cuda-runtime==13.5.76 nvidia-cuda-nvrtc==13.5.79 \
    nvidia-cufft==12.5.0.65 nvidia-curand==10.4.5.76 \
    nvidia-cudnn-cu13==9.29.0.40 nvidia-nvjitlink==13.5.79 \
    && find /usr/src/.venv -path '*/nvidia/*/lib' -type d > /etc/ld.so.conf.d/speech.conf \
    && ldconfig \
    && .venv/bin/python -c "import onnxruntime as ort; assert 'CUDAExecutionProvider' in ort.get_available_providers()"
