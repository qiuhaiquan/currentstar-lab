cmake_minimum_required(VERSION 3.16)
project(CurrentStarLab VERSION 2.0.0 LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)

add_library(currentlab_core STATIC
  src/plugin.cpp
  src/engine.cpp
  src/embedded_scenes.cpp
)
target_include_directories(currentlab_core PUBLIC include)
target_compile_options(currentlab_core PRIVATE -Wall -Wextra -Wno-unused-parameter)

add_executable(currentlab_cli src/main_cli.cpp)
target_link_libraries(currentlab_cli PRIVATE currentlab_core)

if(WIN32)
  add_executable(CurrentStarLab WIN32 src/main_win32.cpp)
  target_link_libraries(CurrentStarLab PRIVATE currentlab_core gdi32 user32)
  set_target_properties(CurrentStarLab PROPERTIES OUTPUT_NAME "CurrentStarLab")
  if(MINGW)
    target_link_options(CurrentStarLab PRIVATE -municode -mwindows)
    target_compile_options(CurrentStarLab PRIVATE -finput-charset=UTF-8 -fexec-charset=UTF-8)
  endif()
endif()

include(CTest)
if(BUILD_TESTING)
  add_executable(currentlab_tests tests/test_engine.cpp)
  target_link_libraries(currentlab_tests PRIVATE currentlab_core)
  add_test(NAME currentlab_tests COMMAND currentlab_tests)
endif()
