export { BUILT_IN_PROTOCOLS, REQUEST_GRANT_PROTOCOL } from './builtInProtocols';
export { analyzeProtocolMapping, formatCapturedValue, type ProtocolTraceMap } from './protocolAnalysis';
export {
  autoMapProtocolSignals,
  nameMatchScore,
  rankedSignalOptions,
  type ProtocolAutoMapResult,
} from './protocolAutoMap';
export { mappedSignalIds, parseProtocolMappingFile, resolveProtocolMapping } from './protocolMappingFile';
export {
  parseProtocolSchema,
  ruleEnabled,
  validateProtocolMapping,
  validateProtocolSchema,
} from './protocolSchema';
export {
  DEFAULT_HANDSHAKE_DRAFT,
  buildHandshakeSchema,
  createPayloadDraft,
  payloadEventLabel,
  payloadEventSpec,
  payloadRelationshipDescription,
  validateHandshakeDraft,
  type HandshakeDraft,
  type PayloadDraft,
  type PayloadEvent,
  type PayloadRole,
} from './customProtocolBuilder';
