#!/bin/sh
# ffmpeg for the Android app: only what nuvo-core asks for. Usage: build.sh arm64-v8a|x86_64
set -e
. /d/android-toolchain/env.sh; . /d/android-toolchain/ndk-env.sh
ABI=$1; ROOT=/d/android-toolchain/ffsrc; W=D:/android-toolchain/ffsrc
B="D:/android-toolchain/sdk/ndk/28.2.13676358/toolchains/llvm/prebuilt/windows-x86_64/bin"
MAKE="/d/android-toolchain/sdk/ndk/28.2.13676358/prebuilt/windows-x86_64/bin/make.exe"
case $ABI in arm64-v8a) T=aarch64-linux-android26; ARCH=aarch64; X=;; x86_64) T=x86_64-linux-android26; ARCH=x86_64; X=--disable-x86asm;; esac
P=$W/out-$ABI; mkdir -p "$ROOT/out-$ABI/lib" "$ROOT/out-$ABI/include/lame"
# lame: plain C, no configure needed
L=$ROOT/lame-3.100
cat > "$ROOT/out-$ABI/config.h" <<C
#define HAVE_STDINT_H 1
#define HAVE_INTTYPES_H 1
#define HAVE_STRING_H 1
#define HAVE_STRCHR 1
#define HAVE_MEMCPY 1
#define HAVE_LIMITS_H 1
#define HAVE_ERRNO_H 1
#define HAVE_FCNTL_H 1
#define STDC_HEADERS 1
#define HAVE_INT8_T 1
#define PROTOTYPES 1
#define LAME_LIBRARY_BUILD 1
#define USE_FAST_LOG 1
#define PACKAGE "lame"
#define VERSION "3.100"
typedef long double ieee854_float80_t;
typedef double ieee754_float64_t;
typedef float ieee754_float32_t;
C
cd "$L/libmp3lame"; rm -f *.o
for f in *.c; do "$B/clang.exe" --target=$T -O2 -fPIC -w -DHAVE_CONFIG_H -I"$P" -I"$W/lame-3.100/include" -I. -c $f -o ${f%.c}.o; done
"$B/llvm-ar.exe" rcs "$P/lib/libmp3lame.a" *.o; rm -f *.o
cp ../include/lame.h "$ROOT/out-$ABI/include/lame/"
mkdir -p "$ROOT/b-$ABI"; cd "$ROOT/b-$ABI"
export TMPDIR=./tmp; mkdir -p tmp
../ffmpeg-7.1.1/configure --target-os=android --arch=$ARCH --enable-cross-compile $X \
 --cc="$B/clang.exe --target=$T" --cxx="$B/clang++.exe --target=$T" --ld="$B/clang.exe --target=$T" --ar="$B/llvm-ar.exe" --nm="$B/llvm-nm.exe" --ranlib="$B/llvm-ranlib.exe" --strip="$B/llvm-strip.exe" --host-cc="$B/clang.exe --target=$T" --disable-stripping \
 --pkg-config=false --disable-autodetect --disable-everything --disable-doc --disable-ffplay --disable-ffprobe --disable-network --disable-debug --disable-avdevice --disable-postproc --disable-swscale --enable-small --enable-pic \
 --enable-libmp3lame --enable-zlib \
 --enable-protocol=file,pipe,crypto \
 --enable-demuxer=aac,ac3,aiff,ape,asf,avi,caf,dsf,eac3,flac,flv,h264,matroska,mov,mp3,mpegts,mpegps,ogg,tta,w64,wav,wv,pcm_f32le,pcm_s16le \
 --enable-decoder=aac,aac_latm,ac3,alac,ape,dsd_lsbf,dsd_msbf,dsd_lsbf_planar,dsd_msbf_planar,eac3,flac,mp1,mp2,mp3,opus,tta,vorbis,wavpack,wmav1,wmav2,wmapro,wmalossless,pcm_alaw,pcm_mulaw,pcm_f32le,pcm_f64le,pcm_s16be,pcm_s16le,pcm_s24be,pcm_s24le,pcm_s32be,pcm_s32le,pcm_s8,pcm_u8,adpcm_ima_wav,adpcm_ms,h264,hevc,vp8,vp9,av1 \
 --enable-parser=aac,aac_latm,ac3,flac,h264,hevc,mpegaudio,opus,vorbis,vp8,vp9,av1 \
 --enable-encoder=aac,libmp3lame,pcm_f32le,pcm_s16le,flac \
 --enable-muxer=mp4,ipod,mp3,ogg,opus,flac,wav,pcm_f32le,pcm_s16le,null \
 --enable-bsf=aac_adtstoasc,extract_extradata,h264_mp4toannexb \
 --enable-filter=aresample,aformat,anull,atrim,asetpts,atempo,volume,loudnorm,afade,trim,setpts,null,copy,concat,amix,apad,adelay,equalizer,highpass,lowpass \
 --extra-cflags="-I$P/include" --extra-ldflags="-L$P/lib -pie -Wl,-z,max-page-size=16384" --extra-libs=-lm > configure.log 2>&1 || { tail -30 configure.log; tail -30 ffbuild/config.log; exit 1; }
sed -i "s#/d/android-toolchain#D:/android-toolchain#g" Makefile ffbuild/config.mak ffbuild/config.sh 2>/dev/null || true; "$MAKE" -j10 ffmpeg > make.log 2>&1 || { grep -m5 -i "error" make.log; tail -15 make.log; exit 1; }
ls -la ffmpeg*
