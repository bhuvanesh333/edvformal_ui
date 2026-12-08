import type { RtlDesign, RtlLogic } from '@core/domain/models/schematic';
import type {
  RtlEngineStatus,
  RtlLogicRequest,
  RtlSchematicPort,
  RtlSchematicRequest,
} from '@core/ports/RtlSchematicPort';
import { domainError, err, ok, type Result } from '@core/result/Result';
import { FIXTURE_DESIGN, FIXTURE_LOGIC_BY_MODULE } from './schematicFixture';

/** Simulated elaboration delay, so loading states are exercised. */
const ELABORATION_DELAY_MS = 220;

const delay = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * `RtlSchematicPort` served from the bundled example design.
 *
 * Reports `available: false` with a null executable, which is the truth in a
 * browser: neither Slang nor Yosys is present. The screen surfaces that as a
 * notice rather than an error, because the fixture still exercises every view.
 */
export class FixtureRtlSchematicAdapter implements RtlSchematicPort {
  async status(_request: RtlSchematicRequest): Promise<Result<RtlEngineStatus>> {
    await delay(40);
    return ok({ available: false, executable: null });
  }

  async generate(_request: RtlSchematicRequest): Promise<Result<RtlDesign>> {
    await delay(ELABORATION_DELAY_MS);
    return ok(FIXTURE_DESIGN);
  }

  async logicStatus(_request: RtlSchematicRequest): Promise<Result<RtlEngineStatus>> {
    await delay(40);
    return ok({ available: false, executable: null });
  }

  async logic(request: RtlLogicRequest): Promise<Result<RtlLogic>> {
    await delay(ELABORATION_DELAY_MS);

    const logic = FIXTURE_LOGIC_BY_MODULE[request.module];
    if (!logic) {
      return err(
        domainError(
          'UNSUPPORTED',
          `The bundled example has no elaborated logic for "${request.module}". ` +
            'Only fifo_ctrl is included; a real Yosys run would cover every module.',
        ),
      );
    }
    return ok(logic);
  }
}
