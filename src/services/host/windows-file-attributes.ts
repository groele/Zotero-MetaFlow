interface WindowsFileAPI {
  open: (name: string) => {
    declare: (name: string, abi: unknown, result: unknown, argument: unknown) => (path: string) => number;
    close: () => void;
  };
  winapi_abi: unknown;
  uint32_t: unknown;
  jschar: { ptr: unknown };
}

/** Gecko's Windows stat follows junctions; check the directory entry itself. */
export function windowsFileAttributes(path: string): number {
  const { ctypes } = ChromeUtils.importESModule("resource://gre/modules/ctypes.sys.mjs") as { ctypes: WindowsFileAPI };
  const library = ctypes.open("kernel32.dll");
  try {
    const getAttributes = library.declare("GetFileAttributesW", ctypes.winapi_abi, ctypes.uint32_t, ctypes.jschar.ptr);
    return getAttributes(path);
  }
  finally {
    library.close();
  }
}
