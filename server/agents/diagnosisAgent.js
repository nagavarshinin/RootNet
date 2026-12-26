const FAULT_CATALOG = {
  battery_thermal: {
    title: 'Battery Thermal Risk',
    rootCause: 'Elevated battery pack temperature with voltage sag under load',
    description: 'ML classifier detected thermal stress patterns in battery temperature and voltage readings.',
    serviceType: 'Battery Thermal Inspection',
  },
  coolant_restriction: {
    title: 'Coolant Flow Restriction',
    rootCause: 'Low coolant circulation causing heat buildup',
    description: 'Coolant flow rate dropped below nominal operating envelope while temperature climbed.',
    serviceType: 'Cooling System Flush',
  },
  powertrain_vibration: {
    title: 'Powertrain Vibration Alert',
    rootCause: 'Excessive drivetrain vibration at elevated RPM',
    description: 'Vibration sensor signature matches bearing wear or drivetrain imbalance.',
    serviceType: 'Powertrain Alignment & Inspection',
  },
  pressure_drop: {
    title: 'Hydraulic Pressure Drop',
    rootCause: 'System pressure fell below safe threshold',
    description: 'Pressure reading indicates potential seal leak or pump efficiency loss.',
    serviceType: 'Pressure & Seal Diagnostics',
  },
  sensor_drift: {
    title: 'Sensor Calibration Drift',
    rootCause: 'Cross-sensor variance inconsistent with normal driving state',
    description: 'Multiple sensor channels drifted outside correlated healthy patterns.',
    serviceType: 'Sensor Calibration Check',
  },
  none: {
    title: 'No Active Fault',
    rootCause: 'All sensors within normal operating envelope',
    description: 'Vehicle telemetry matches healthy trained baseline.',
    serviceType: 'Routine Checkup',
  },
};

function mapSeverity(predictedStatus, faultCategory) {
  if (predictedStatus === 'critical') return 'critical';
  if (predictedStatus === 'warning') {
    return faultCategory === 'battery_thermal' || faultCategory === 'coolant_restriction'
      ? 'high'
      : 'medium';
  }
  return 'low';
}

export const diagnosisAgent = {
  name: 'Diagnosis Agent',

  async run(state, { repo }) {
    const { vehicle, reading, mlPrediction, anomalies } = state;
    const faultKey = mlPrediction.predictedFault in FAULT_CATALOG ? mlPrediction.predictedFault : 'none';
    const meta = FAULT_CATALOG[faultKey];

    const explanation =
      mlPrediction.predictedStatus === 'healthy'
        ? `${vehicle.name} is operating normally (${mlPrediction.statusConfidence}% confident, model ${mlPrediction.modelVersion}).`
        : `${meta.description} ${anomalies.length ? `Observed: ${anomalies.join(', ')}.` : ''} (${mlPrediction.confidence}% confident, model ${mlPrediction.modelVersion}).`;

    const savedPrediction = repo.insertPrediction({
      vehicleId: vehicle.id,
      readingId: reading.id,
      modelVersion: mlPrediction.modelVersion,
      datasetSource: mlPrediction.datasetSource,
      predictedStatus: mlPrediction.predictedStatus,
      predictedFault: faultKey,
      healthScore: mlPrediction.healthScore,
      confidence: mlPrediction.confidence,
      anomalyScore: mlPrediction.anomalyScore,
      isAnomaly: mlPrediction.isAnomaly,
      statusProbabilities: mlPrediction.statusProbabilities,
      faultProbabilities: mlPrediction.faultProbabilities,
      explanation,
    });

    repo.updateVehicleHealth(vehicle.id, mlPrediction.healthScore, mlPrediction.predictedStatus, reading.recordedAt);
    state.prediction = savedPrediction;
    state.recommendedServiceType = meta.serviceType;

    if (mlPrediction.predictedStatus === 'healthy' && faultKey === 'none') {
      repo.resolveOpenFaultsForVehicle(vehicle.id);
      state.fault = null;
      return {
        status: 'ok',
        summary: `Healthy condition confirmed (${mlPrediction.healthScore}%). Any resolved open alerts cleared.`,
      };
    }

    const severity = mapSeverity(mlPrediction.predictedStatus, faultKey);
    const existing = repo.getOpenFaultByVehicleAndCategory(vehicle.id, faultKey);

    let faultRecord = existing;
    if (!faultRecord) {
      faultRecord = repo.insertFault({
        vehicleId: vehicle.id,
        predictionId: savedPrediction.id,
        title: meta.title,
        category: faultKey,
        severity,
        description: explanation,
        rootCause: meta.rootCause,
      });

      repo.insertAlert({
        vehicleId: vehicle.id,
        faultId: faultRecord.id,
        title: meta.title,
        target: vehicle.license_plate,
        severity: severity === 'critical' ? 'critical' : 'warning',
      });

      repo.logActivity(
        'fault',
        'Diagnosis Agent',
        `${meta.title} (${severity.toUpperCase()}) predicted for ${vehicle.name} (${vehicle.license_plate}) — score ${mlPrediction.healthScore}%`,
        vehicle.id
      );
    }

    state.fault = faultRecord;
    return {
      status: 'ok',
      summary: `Diagnosed ${meta.title} (${mlPrediction.predictedStatus}, ${mlPrediction.healthScore}% health, ${mlPrediction.confidence}% confidence).`,
    };
  },
};
