cmake_minimum_required(VERSION 3.15)
project(voiceme_tempo LANGUAGES C)

add_executable(voiceme-tempo ../voiceme-tempo.c "${SONIC_SOURCE}/sonic.c")
target_include_directories(voiceme-tempo PRIVATE "${SONIC_SOURCE}")
target_compile_definitions(voiceme-tempo PRIVATE _CRT_SECURE_NO_WARNINGS)
set_property(TARGET voiceme-tempo PROPERTY MSVC_RUNTIME_LIBRARY "MultiThreaded$<$<CONFIG:Debug>:Debug>")
