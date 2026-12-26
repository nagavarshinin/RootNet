export const customerEngagementAgent = {
  name: 'Customer Engagement Agent',

  async run(state, { repo }) {
    const { vehicle, prediction, fault } = state;
    if (!prediction) {
      return { status: 'skipped', summary: 'No prediction available to communicate.' };
    }

    let message;
    let title;
    let severity = 'info';

    if (prediction.predictedStatus === 'critical') {
      severity = 'critical';
      title = `Urgent check needed for ${vehicle.name}`;
      message = `We detected "${fault?.title || 'a critical issue'}" on your ${vehicle.name} (${vehicle.license_plate}). Health score is ${prediction.healthScore}%. Please limit driving and visit service soon.`;
    } else if (prediction.predictedStatus === 'warning') {
      severity = 'warning';
      title = `Service reminder for ${vehicle.name}`;
      message = `Early warning: "${fault?.title || 'an issue'}" spotted on your ${vehicle.name} (${vehicle.license_plate}). Health score is ${prediction.healthScore}%. Booking a checkup soon is recommended.`;
    } else {
      return {
        status: 'ok',
        summary: `Vehicle ${vehicle.license_plate} is healthy — no alarm notification sent.`,
      };
    }

    const notification = repo.insertNotification({
      userId: vehicle.owner_user_id || null,
      vehicleId: vehicle.id,
      title,
      message,
      severity,
    });
    state.notification = notification;

    return {
      status: 'ok',
      summary: `Customer notification sent (${severity}): "${title}".`,
    };
  },

  answerQuestion({ question, vehicle, latestReading, latestPrediction, openFaults, appointments }) {
    const q = String(question || '').trim().toLowerCase();

    if (!vehicle) {
      return { reply: 'No vehicle is currently selected.', suggestedAction: null };
    }

    if (q.includes('book') || q.includes('schedule') || q.includes('appointment')) {
      return {
        reply: `Opening service scheduling for your ${vehicle.name} (${vehicle.license_plate}).`,
        suggestedAction: 'open-booking',
      };
    }

    if (q.includes('check') || q.includes('scan') || q.includes('diagnostic')) {
      return {
        reply: `Running a live ML health check on your ${vehicle.name}.`,
        suggestedAction: 'run-diagnostics',
      };
    }

    if (q.includes('sensor') || q.includes('temp') || q.includes('vibrat') || q.includes('rpm') || q.includes('pressure') || q.includes('volt')) {
      if (!latestReading) {
        return {
          reply: `No sensor readings have been recorded yet for ${vehicle.name}. Run a health check to capture one.`,
          suggestedAction: null,
        };
      }
      return {
        reply: `Latest sensors for ${vehicle.name}: Temp ${latestReading.temperature_c}°C, Vibration ${latestReading.vibration_mms} mm/s, RPM ${latestReading.rpm}, Pressure ${latestReading.pressure_bar} bar, Voltage ${latestReading.voltage_v} V, Coolant ${latestReading.coolant_flow_lpm} L/min.`,
        suggestedAction: null,
      };
    }

    if (q.includes('fault') || q.includes('problem') || q.includes('issue') || q.includes('wrong') || q.includes('alert') || q.includes('battery')) {
      if (!openFaults || openFaults.length === 0) {
        return {
          reply: `Good news — no open problems found for your ${vehicle.name} (${vehicle.license_plate}).`,
          suggestedAction: null,
        };
      }
      const primary = openFaults[0];
      return {
        reply: `${vehicle.name} has ${openFaults.length} open issue${openFaults.length > 1 ? 's' : ''}: ${primary.title}. ${primary.root_cause || primary.description}`,
        suggestedAction: 'open-booking',
      };
    }

    if (q.includes('upcoming') || q.includes('next service')) {
      if (!appointments || appointments.length === 0) {
        return {
          reply: `You have no upcoming appointments for ${vehicle.name}. Would you like to book one?`,
          suggestedAction: null,
        };
      }
      const next = appointments[0];
      return {
        reply: `Next service for ${vehicle.name}: ${next.service_type} at ${next.time_label} (${next.status}).`,
        suggestedAction: 'tab-service',
      };
    }

    const scoreNote =
      vehicle.health_score >= 80
        ? 'running smoothly'
        : vehicle.health_score >= 45
        ? 'needs a routine checkup soon'
        : 'needs urgent attention';

    const predNote = latestPrediction
      ? ` Latest ML model (${latestPrediction.modelVersion}) reports ${latestPrediction.confidence}% confidence.`
      : '';

    return {
      reply: `Your ${vehicle.name} (${vehicle.license_plate}) health score is ${vehicle.health_score}% — ${scoreNote}.${predNote}`,
      suggestedAction: null,
    };
  },
};
