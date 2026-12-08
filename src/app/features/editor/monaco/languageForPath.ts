import { EditorLanguage } from '@core/domain/enums';

/** Pick the editor language for a path. */
export function languageForPath(path: string): EditorLanguage {
  if (/\.(sv|svh|sva)$/i.test(path)) return EditorLanguage.SystemVerilog;
  if (/\.(v|vh)$/i.test(path)) return EditorLanguage.Verilog;
  if (/\.sby$/i.test(path)) return EditorLanguage.Sby;
  if (/\.tcl$/i.test(path)) return EditorLanguage.Tcl;
  return EditorLanguage.PlainText;
}
