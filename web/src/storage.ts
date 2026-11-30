import config from "./config"

type DirectoryHandle = FileSystemDirectoryHandle & AsyncIterable<[string, FileSystemHandle]>

const folderPromise = navigator.storage.getDirectory()
  .then(async root => {
    //remove old versions
    for await (const [name] of root as DirectoryHandle) {
      if (name != config.piperVer)
        await root.removeEntry(name, {recursive: true})
    }
    return root.getDirectoryHandle(config.piperVer, {create: true})
  })

export async function getFile(name: string, fetchFile?: () => Promise<Blob>): Promise<Blob> {
  const folder = await folderPromise
  try {
    const file = await folder.getFileHandle(name)
    const blob = await file.getFile()
    //a file is empty until its first write is closed, and stays empty if that write never finished
    if (blob.size == 0) throw new DOMException("Empty file", "NotFoundError")
    return blob
  }
  catch (err) {
    if (fetchFile && err instanceof DOMException && err.name == "NotFoundError") {
      const blob = await fetchFile()
      //on disk before the caller is told it is there: a voice is read back from disk as soon as it counts as installed
      await putFile(name, blob).catch(console.error)
      return blob
    }
    else {
      throw err
    }
  }
}

export async function putFile(name: string, blob: Blob): Promise<void> {
  const folder = await folderPromise
  const file = await folder.getFileHandle(name, {create: true})
  const writable = await file.createWritable()
  await writable.write(blob)
  await writable.close()
}

export async function deleteFile(name: string) {
  const folder = await folderPromise
  await folder.removeEntry(name)
}

export function getStats() {
  return navigator.storage.estimate()
}

export function requestPersistence() {
  return navigator.storage.persist()
}
