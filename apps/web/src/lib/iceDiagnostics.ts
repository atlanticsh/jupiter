/**
 * M2 basic connection diagnostics.
 *
 * The sampler exposes only sanitized, human-safe fields: ICE/transport state,
 * selected candidate *types*, and RTT. Raw candidates, IP addresses, ports,
 * and candidate IDs are never read out of the stats report — the milestone
 * forbids logging them.
 */

export type CandidateType = 'host' | 'srflx' | 'prflx' | 'relay' | 'unknown'

export interface IceDiagnosticsSnapshot {
  iceState: RTCIceConnectionState
  connectionState: RTCPeerConnectionState
  selectedLocalType: CandidateType | null
  selectedRemoteType: CandidateType | null
  /** Round-trip time in milliseconds; null while unknown. */
  rttMs: number | null
}

const KNOWN_CANDIDATE_TYPES: readonly string[] = ['host', 'srflx', 'prflx', 'relay']

export function sanitizeCandidateType(value: unknown): CandidateType {
  if (typeof value === 'string' && (KNOWN_CANDIDATE_TYPES as readonly string[]).includes(value)) {
    return value as CandidateType
  }
  return 'unknown'
}

export interface IceDiagnostics {
  sample(): Promise<IceDiagnosticsSnapshot | null>
}

interface NominatedPairView {
  localCandidateId?: unknown
  remoteCandidateId?: unknown
  currentRoundTripTime?: unknown
}

export function createIceDiagnostics(pc: RTCPeerConnection): IceDiagnostics {
  async function sample(): Promise<IceDiagnosticsSnapshot | null> {
    let report: RTCStatsReport
    try {
      report = await pc.getStats()
    } catch {
      // A transient getStats failure must not kill the sampler.
      return null
    }

    const candidatesById = new Map<string, { candidateType: unknown }>()
    const nominatedPairs: NominatedPairView[] = []

    report.forEach((entry) => {
      const record = entry as unknown as Record<string, unknown>
      if (record.type === 'local-candidate' || record.type === 'remote-candidate') {
        if (typeof record.id === 'string') {
          candidatesById.set(record.id, { candidateType: record.candidateType })
        }
      } else if (
        record.type === 'candidate-pair' &&
        record.state === 'succeeded' &&
        (record.nominated === true || record.selected === true)
      ) {
        nominatedPairs.push({
          localCandidateId: record.localCandidateId,
          remoteCandidateId: record.remoteCandidateId,
          currentRoundTripTime: record.currentRoundTripTime,
        })
      }
    })

    const pair = nominatedPairs[0]
    const local =
      typeof pair?.localCandidateId === 'string'
        ? candidatesById.get(pair.localCandidateId)
        : undefined
    const remote =
      typeof pair?.remoteCandidateId === 'string'
        ? candidatesById.get(pair.remoteCandidateId)
        : undefined

    return {
      iceState: pc.iceConnectionState,
      connectionState: pc.connectionState,
      selectedLocalType: local ? sanitizeCandidateType(local.candidateType) : null,
      selectedRemoteType: remote ? sanitizeCandidateType(remote.candidateType) : null,
      rttMs:
        typeof pair?.currentRoundTripTime === 'number'
          ? Math.round(pair.currentRoundTripTime * 1000)
          : null,
    }
  }

  return { sample }
}
