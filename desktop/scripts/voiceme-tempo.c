#include <stdio.h>
#include <wchar.h>
#include "sonic.h"

static int drain(sonicStream stream, FILE *output) {
    short buffer[2048];
    int count;
    while ((count = sonicReadShortFromStream(stream, buffer, 2048)) > 0) {
        if (fwrite(buffer, sizeof(short), count, output) != (size_t)count) return 0;
    }
    return 1;
}

int wmain(int argc, wchar_t **argv) {
    if (argc != 4) return 1;
    float speed = (float)wcstod(argv[1], NULL);
    if (!(speed >= 0.9f && speed <= 1.1f)) return 1;
    FILE *input = _wfopen(argv[2], L"rb");
    FILE *output = _wfopen(argv[3], L"wb");
    sonicStream stream = sonicCreateStream(24000, 1);
    int ok = input && output && stream;
    if (ok) {
        short buffer[2048];
        size_t count;
        sonicSetSpeed(stream, speed);
        while (ok && (count = fread(buffer, sizeof(short), 2048, input)) > 0) {
            ok = sonicWriteShortToStream(stream, buffer, (int)count) && drain(stream, output);
        }
        ok = ok && !ferror(input) && sonicFlushStream(stream) && drain(stream, output);
    }
    if (stream) sonicDestroyStream(stream);
    if (input) fclose(input);
    if (output && fclose(output)) ok = 0;
    return ok ? 0 : 1;
}
