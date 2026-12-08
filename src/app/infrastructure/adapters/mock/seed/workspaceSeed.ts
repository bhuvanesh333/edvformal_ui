import type { Workspace } from '@core/domain/models';

export const SEED_WORKSPACES: readonly Workspace[] = [
  {
    id: 'ws-soc-top',
    name: 'soc_top_fpv',
    path: '/home/eda/workspaces/soc_top_fpv',
    topModule: 'soc_top',
    mode: 'prove',
    fileCount: 7,
    projectCount: 2,
    lastOpenedAt: '2026-09-08T18:00:00.000Z',
  },
  {
    id: 'ws-cpu-core',
    name: 'cpu_core_bmc',
    path: '/home/eda/workspaces/cpu_core_bmc',
    topModule: 'cpu_core',
    mode: 'bmc',
    fileCount: 5,
    projectCount: 1,
    lastOpenedAt: '2026-09-07T09:30:00.000Z',
  },
  {
    id: 'ws-dma',
    name: 'dma_engine_fpv',
    path: '/nfs/proj/dma/dma_engine_fpv',
    topModule: 'dma_engine',
    mode: 'prove',
    fileCount: 6,
    projectCount: 3,
    lastOpenedAt: '2026-09-05T14:15:00.000Z',
  },
];
