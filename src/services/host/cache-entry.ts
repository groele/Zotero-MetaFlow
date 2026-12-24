// Gecko 140/153 nsLocalFileWin::IsSymlink alone cannot detect a junction.
// On the SAME nsIFile, fileSize invokes ResolveAndStat before target is read.
// A failed resolution or redirected entry must never be treated as a new file.
export async function isDirectEntry(path: string): Promise<boolean> {
  const file = await IOUtils.getFile(path);
  if (file.isSymlink())
    return false;
  if (!/^[a-z]:[\\/]/i.test(path))
    return true;
  const size = file.fileSize;
  if (!Number.isFinite(size) || size < 0)
    return false;
  const target = file.target;
  return !!target && target === file.path;
}

// A broken link may report NotFound even though its directory entry exists.
export async function isMissingWindowsEntry(path: string): Promise<boolean> {
  const parent = PathUtils.parent(path);
  if (!parent)
    return false;
  const comparable = (p: string) => p.replaceAll("/", "\\").replace(/\\+$/, "").toLowerCase();
  try {
    const children = await IOUtils.getChildren(parent);
    return !children.some(child => comparable(child) === comparable(path));
  }
  catch (error) {
    if ((error as { name?: string })?.name === "NotFoundError")
      return true; // The caller also validates the parent chain.
    throw error;
  }
}
