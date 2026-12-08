import { ProofStatus } from '@core/domain/enums';

/**
 * Presentation metadata for each proof status.
 *
 * Centralised so the property table, status bar, coverage tiles, FCV/FEC tables
 * and the waveform header all agree on colour, label and glyph. The colours
 * reference antd's semantic palette rather than hardcoded hex values so the
 * theme algorithm stays in control.
 */
export interface StatusPresentation {
  readonly label: string;
  /** antd `Tag` colour name or preset. */
  readonly tagColor: string;
  /** antd `Badge` status for dot indicators. */
  readonly badgeStatus: 'success' | 'error' | 'processing' | 'warning' | 'default';
  /** Shape-coded glyph, carried over from the reference design. */
  readonly glyph: string;
  /** Progress-bar / chart stroke, resolved from the antd token set at runtime. */
  readonly tokenKey: 'colorSuccess' | 'colorError' | 'colorInfo' | 'colorWarning' | 'colorTextQuaternary';
}

export const STATUS_PRESENTATION: Readonly<Record<ProofStatus, StatusPresentation>> = {
  [ProofStatus.Proven]: {
    label: 'Proven',
    tagColor: 'success',
    badgeStatus: 'success',
    glyph: '●',
    tokenKey: 'colorSuccess',
  },
  [ProofStatus.Falsified]: {
    label: 'Falsified',
    tagColor: 'error',
    badgeStatus: 'error',
    glyph: '◆',
    tokenKey: 'colorError',
  },
  [ProofStatus.Bounded]: {
    label: 'Bounded',
    tagColor: 'blue',
    badgeStatus: 'processing',
    glyph: '◐',
    tokenKey: 'colorInfo',
  },
  [ProofStatus.Undetermined]: {
    label: 'Undet',
    tagColor: 'warning',
    badgeStatus: 'warning',
    glyph: '○',
    tokenKey: 'colorWarning',
  },
  [ProofStatus.Running]: {
    label: 'Running',
    tagColor: 'processing',
    badgeStatus: 'processing',
    glyph: '◌',
    tokenKey: 'colorInfo',
  },
  [ProofStatus.Error]: {
    label: 'Error',
    tagColor: 'default',
    badgeStatus: 'default',
    glyph: '▮',
    tokenKey: 'colorTextQuaternary',
  },
};

export const statusLabel = (status: ProofStatus): string => STATUS_PRESENTATION[status].label;
