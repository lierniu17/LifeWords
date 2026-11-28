// "I'm tired / I'm stopping" detection — re-exported from the shared package
// so the Bridge's voice-command endpoint uses the exact same phrase table.
export { detectStopIntent, STOP_PHRASES } from "@app/shared";
