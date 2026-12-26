export const schedulingAgent = {
  name: 'Scheduling Agent',

  async run(state, { repo }) {
    const { vehicle, prediction, fault, recommendedServiceType } = state;
    if (!prediction || prediction.predictedStatus !== 'critical' || !fault) {
      return {
        status: 'skipped',
        summary: 'Auto-scheduling only triggers for critical diagnosed faults.',
      };
    }

    const serviceType = recommendedServiceType || fault.title;
    const existing = repo.getOpenAppointmentForVehicleService(vehicle.id, serviceType);
    if (existing) {
      return {
        status: 'ok',
        summary: `Existing appointment (${existing.time_label}) already active for ${serviceType}.`,
      };
    }

    // Pick available technician matching fault specialty, or first available
    const techs = repo.getTechnicians().filter((t) => t.status === 'available');
    const chosenTech =
      techs.find((t) => t.specialty === fault.category) || techs[0] || null;

    const scheduledDate = new Date(Date.now() + 2 * 60 * 60 * 1000);
    const timeLabel = scheduledDate.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });

    const appointment = repo.insertAppointment({
      vehicleId: vehicle.id,
      vehicleName: vehicle.name,
      ownerUserId: vehicle.owner_user_id || null,
      technicianId: chosenTech?.id || null,
      serviceType,
      scheduledFor: scheduledDate.toISOString(),
      timeLabel,
      priority: 'urgent',
      createdByAgent: true,
    });

    if (chosenTech) {
      repo.assignTechnician(chosenTech.id, {
        task: fault.title,
        vehicleId: vehicle.id,
        faultId: fault.id,
      });
    }

    state.appointment = appointment;
    return {
      status: 'ok',
      summary: chosenTech
        ? `Auto-scheduled urgent ${serviceType} at ${timeLabel} and assigned ${chosenTech.name}.`
        : `Auto-scheduled urgent ${serviceType} at ${timeLabel} (no free technician yet).`,
    };
  },
};
