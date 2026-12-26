import { dataAnalysisAgent } from './dataAnalysisAgent.js';
import { diagnosisAgent } from './diagnosisAgent.js';
import { customerEngagementAgent } from './customerEngagementAgent.js';
import { schedulingAgent } from './schedulingAgent.js';
import { manufacturingInsightsAgent } from './manufacturingInsightsAgent.js';

/**
 * Master Agent orchestrator modeled as an explicit state graph:
 *   Data Analysis -> Diagnosis -> [Customer Engagement] -> [Scheduling] -> [Manufacturing Insights]
 */
export class MasterAgent {
  constructor({ repo, mlClient }) {
    this.repo = repo;
    this.mlClient = mlClient;
  }

  async runTelemetryWorkflow({ vehicleId, readingInput, triggerType = 'telemetry' }) {
    const vehicle = this.repo.getVehicleById(vehicleId);
    if (!vehicle) {
      throw new Error(`Vehicle not found: ${vehicleId}`);
    }

    const startedAt = Date.now();
    const state = {
      vehicle,
      readingInput,
      triggerType,
      reading: null,
      mlPrediction: null,
      anomalies: [],
      prediction: null,
      fault: null,
      notification: null,
      appointment: null,
      manufacturingReport: null,
    };
    const steps = [];

    const executeNode = async (agentName, fn) => {
      const t0 = Date.now();
      try {
        const result = await fn();
        steps.push({
          agent: agentName,
          status: result?.status || 'ok',
          summary: result?.summary || 'Completed.',
          durationMs: Date.now() - t0,
        });
      } catch (err) {
        steps.push({
          agent: agentName,
          status: 'error',
          summary: err instanceof Error ? err.message : 'Agent step failed.',
          durationMs: Date.now() - t0,
        });
        throw err;
      }
    };

    // Node 1: Data Analysis Agent (real IsolationForest + sensor validation)
    await executeNode(dataAnalysisAgent.name, () =>
      dataAnalysisAgent.run(state, { repo: this.repo, mlClient: this.mlClient })
    );

    // Node 2: Diagnosis Agent (real RandomForest health + fault classification)
    await executeNode(diagnosisAgent.name, () =>
      diagnosisAgent.run(state, { repo: this.repo })
    );

    // Conditional Edge: Engage customer if warning/critical
    if (state.prediction && state.prediction.predictedStatus !== 'healthy') {
      await executeNode(customerEngagementAgent.name, () =>
        customerEngagementAgent.run(state, { repo: this.repo })
      );
    } else {
      steps.push({
        agent: customerEngagementAgent.name,
        status: 'skipped',
        summary: 'Vehicle is healthy — no alert notification needed.',
        durationMs: 0,
      });
    }

    // Conditional Edge: Auto-schedule & assign technician if critical
    if (state.prediction && state.prediction.predictedStatus === 'critical') {
      await executeNode(schedulingAgent.name, () =>
        schedulingAgent.run(state, { repo: this.repo })
      );

      // Update manufacturing report when recurring defect hits critical
      await executeNode(manufacturingInsightsAgent.name, async () => {
        const report = manufacturingInsightsAgent.generateReport(this.repo);
        state.manufacturingReport = report;
        return {
          status: 'ok',
          summary: `Updated report "${report.title}" (${report.affectedCount} vehicle(s) affected).`,
        };
      });
    } else {
      steps.push({
        agent: schedulingAgent.name,
        status: 'skipped',
        summary: 'No urgent scheduling required for non-critical status.',
        durationMs: 0,
      });
      steps.push({
        agent: manufacturingInsightsAgent.name,
        status: 'skipped',
        summary: 'Deferred — no new critical fault event.',
        durationMs: 0,
      });
    }

    const totalMs = Date.now() - startedAt;
    const summary = `${vehicle.name} (${vehicle.license_plate}): ${state.prediction.predictedStatus.toUpperCase()} (${state.prediction.healthScore}%) — ${state.fault?.title || 'Healthy'}`;

    const run = this.repo.insertAgentRun({
      vehicleId: vehicle.id,
      triggerType,
      summary,
      steps,
      durationMs: totalMs,
    });

    return {
      run,
      vehicle: this.repo.getVehicleById(vehicle.id),
      reading: state.reading,
      prediction: state.prediction,
      fault: state.fault,
      notification: state.notification,
      appointment: state.appointment,
      manufacturingReport: state.manufacturingReport,
    };
  }
}
