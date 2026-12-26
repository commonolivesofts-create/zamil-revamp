// Attachments of a form. Saved files are { fileId, fileName, sizeBytes } (`fileId` is blank
// when the old application's file is not available); a file waiting for upload also has `file`.
import { utf8Bytes } from '../../hr/recruitment/shared/formValidation.js'
import { text } from '../../hr/employee-services/shared/formRecords.js'
import { namesOf } from './qtSpec.js'

// The server's allowlist (shared/storage/uploadValidation.js).
export const FILE_TYPES = Object.freeze(
  'jpg jpeg png gif txt doc docx pdf xls xlsx csv ppt pptx odt'.split(' '),
)
const MAX_BYTES = 10 * 1024 * 1024
const MAX_NAME_BYTES = 200
const MAX_FILES = 20
const IMAGE_TYPES = Object.freeze(['jpg', 'jpeg', 'png', 'gif'])
export const ACCEPT = FILE_TYPES.map((type) => `.${type}`).join(',')

const typeOf = (name) => /.\.([^.]+)$/.exec(text(name))?.[1].toLowerCase() ?? ''
// `files` is everything the field would hold; saved files are never refused.
export function acceptFiles(files, imagesOnly = false) {
  const allowed = imagesOnly ? IMAGE_TYPES : FILE_TYPES
  const added = files.filter((file) => file.file)
  const wrongType = added.filter((file) => !allowed.includes(typeOf(file.fileName)))
  const tooLarge = added.filter((file) => file.sizeBytes > MAX_BYTES)
  const empty = added.filter((file) => !file.sizeBytes)
  const longName = added.filter(
    (file) => utf8Bytes(file.fileName) > MAX_NAME_BYTES || /\p{Cc}/u.test(file.fileName),
  )
  const refused = [...wrongType, ...tooLarge, ...empty, ...longName]
  const fitting = files.filter((file) => !refused.includes(file))
  const kept = fitting.filter((file, index) => !file.file || index < MAX_FILES)
  const problems = [
    [
      wrongType.length,
      imagesOnly
        ? 'Only JPG, PNG or GIF images can be attached here.'
        : 'This file type is not allowed. Attach a document, spreadsheet, presentation, text file or image.',
    ],
    [tooLarge.length, 'A file can be at most 10 MB.'],
    [empty.length, 'An empty file cannot be attached.'],
    [longName.length, 'Shorten the file name and try again.'],
    [fitting.length - kept.length, `At most ${MAX_FILES} files can be attached here.`],
  ]
  return { kept, problem: problems.find(([count]) => count)?.[1] ?? '' }
}

// Every list of files in the given sections: { field, code?, files }.
function listsOf(spec, form, keys) {
  return spec.sections
    .filter((section) => keys.includes(section.key))
    .flatMap(namesOf)
    .flatMap((name) => {
      const { kind } = spec.fields[name]
      if (kind === 'files') return [{ field: name, files: form?.[name] ?? [] }]
      if (kind !== 'evidence') return []
      return Object.entries(form?.[name] ?? {}).map(([code, item]) => ({
        field: name,
        code,
        files: item.files ?? [],
      }))
    })
}
const sameList = (a, b) => a.field === b.field && a.code === b.code

// What a save must upload and delete. `before` is the record as it was opened.
export function fileChanges(spec, before, form, keys) {
  const next = listsOf(spec, spec.prepare?.(form) ?? form, keys)
  return {
    added: next.flatMap(({ field, code, files }) =>
      files.filter((file) => file.file).map((file) => ({ field, code, file })),
    ),
    removed: listsOf(spec, before, keys).flatMap((list) => {
      const kept = next.find((item) => sameList(item, list))?.files ?? []
      return list.files.filter(
        (file) => file.fileId && !kept.some((item) => item.fileId === file.fileId),
      )
    }),
  }
}

// Puts files that could not be uploaded back into the form, so the next save tries again.
export function restorePending(form, pending) {
  const next = { ...form }
  for (const { field, code, file } of pending) {
    if (code) {
      const item = next[field][code] ?? { remarks: '', files: [] }
      next[field] = { ...next[field], [code]: { ...item, files: [...item.files, file] } }
    } else next[field] = [...next[field], file]
  }
  return next
}
