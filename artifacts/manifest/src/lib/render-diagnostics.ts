/** Safe to display in production: no input values, stack, URL query or records. */
export function renderErrorCode(error:Error):string {
  if(error.name==="DefinitionValidationError")return "definition-validation";
  if(error.name==="ZodError")return "schema-validation";
  if(/Maximum update depth/i.test(error.message))return "react-update-loop";
  if(/Rendered (more|fewer) hooks/i.test(error.message))return "react-hooks";
  const react=error.message.match(/Minified React error #(\d+)/);
  if(react)return `react-${react[1]}`;
  return error.name==="TypeError"?"type-error":error.name==="RangeError"?"range-error":"render-error";
}
export function renderDiagnostic(error:Error):string {
  const asset=new URL(import.meta.url).pathname.split("/").pop()??"unknown-build";
  return `${renderErrorCode(error)} · ${asset}`;
}
