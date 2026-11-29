import test from "node:test";
import assert from "node:assert/strict";
import {renderDiagnostic,renderErrorCode} from "./render-diagnostics.ts";

test("render diagnostics classify schema and React failures without copying payloads",()=>{
  for(const [name,message,expected] of [
    ["ZodError","sensitive test payload","schema-validation"],
    ["DefinitionValidationError","sensitive test payload","definition-validation"],
    ["TypeError","sensitive test payload","type-error"],
    ["RangeError","sensitive test payload","range-error"],
    ["Error","Maximum update depth exceeded","react-update-loop"],
    ["Error","Rendered fewer hooks than expected","react-hooks"],
    ["Error","Minified React error #31; details=sensitive test payload","react-31"],
    ["CustomNameWithInput","sensitive test payload","render-error"],
  ]) {
    const error=Object.assign(new Error(message),{name:name!});
    assert.equal(renderErrorCode(error),expected);
    const diagnostic=renderDiagnostic(error);
    assert.ok(diagnostic.startsWith(expected!+" · "));
    assert.ok(!diagnostic.includes("sensitive test payload"));
    assert.ok(!diagnostic.includes("CustomNameWithInput"));
  }
});
