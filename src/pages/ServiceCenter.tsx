import React, { useMemo, useState } from 'react';
import { CheckCircle2, Lock, Plus } from 'lucide-react';
import { DashboardLayout } from '../layouts/DashboardLayout';
import { StatusBadge } from '../components/StatusBadge';
import { FaultCard } from '../components/FaultCard';
import { TechnicianCard } from '../components/TechnicianCard';
import { AppointmentCard } from '../components/AppointmentCard';
import { Modal } from '../components/Modal';
import { RealtimeFallback } from '../components/RealtimeFallback';
import { useRealtime } from '../context/useRealtime';
import { useAuth } from '../context/useAuth';
import { mapSeverityToStatus } from '../utils/severity';
import type { AppointmentStatus, Technician } from '../types/domain';

type AppointmentFilter = 'active' | 'all' | 'completed';

export const ServiceCenter: React.FC = () => {
  const {
    snapshot,
    searchQuery,
    assignTechnician,
    releaseTechnician,
    runDiagnostics,
    resolveFault,
    createAppointment,
    updateAppointmentStatus,
  } = useRealtime();
  const { user, openAuthModal } = useAuth();

  const [isAssignModalOpen, setIsAssignModalOpen] = useState(false);
  const [selectedFault, setSelectedFault] = useState<{
    vehicleId: string;
    faultId: string;
    faultTitle: string;
    vehicleName: string;
  } | null>(null);

  const [isTechAssignModalOpen, setIsTechAssignModalOpen] = useState(false);
  const [selectedTech, setSelectedTech] = useState<Technician | null>(null);
  const [customTask, setCustomTask] = useState('');

  const [isAddAptModalOpen, setIsAddAptModalOpen] = useState(false);
  const [newApt, setNewApt] = useState({
    time: '03:00 PM',
    vehicleId: 'v1',
    vehicle: 'Tesla Model 3',
    serviceType: '',
    priority: 'normal' as 'normal' | 'high' | 'urgent',
  });

  const [aptFilter, setAptFilter] = useState<AppointmentFilter>('active');
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);

  const canManageService = Boolean(user && (user.role === 'service' || user.role === 'oem'));
  const q = searchQuery.trim().toLowerCase();

  const openFaultEntries = useMemo(() => {
    if (!snapshot) return [];
    const list = snapshot.vehicles.flatMap((vehicle) =>
      vehicle.faults.map((fault) => ({ vehicle, fault }))
    );
    if (!q) return list;
    return list.filter(
      ({ vehicle, fault }) =>
        vehicle.name.toLowerCase().includes(q) ||
        vehicle.licensePlate.toLowerCase().includes(q) ||
        fault.title.toLowerCase().includes(q)
    );
  }, [snapshot, q]);

  const technicians = useMemo(() => {
    if (!snapshot) return [];
    if (!q) return snapshot.technicians;
    return snapshot.technicians.filter(
      (t) =>
        t.name.toLowerCase().includes(q) ||
        (t.currentTask?.toLowerCase().includes(q) ?? false) ||
        t.specialty.toLowerCase().includes(q)
    );
  }, [snapshot, q]);

  const filteredAppointments = useMemo(() => {
    if (!snapshot) return [];
    return snapshot.appointments.filter((apt) => {
      if (aptFilter === 'active' && (apt.status === 'completed' || apt.status === 'cancelled')) {
        return false;
      }
      if (aptFilter === 'completed' && apt.status !== 'completed') {
        return false;
      }
      if (!q) return true;
      return (
        apt.vehicle.toLowerCase().includes(q) ||
        apt.serviceType.toLowerCase().includes(q) ||
        apt.time.toLowerCase().includes(q)
      );
    });
  }, [snapshot, aptFilter, q]);

  if (!snapshot) {
    return (
      <DashboardLayout>
        <RealtimeFallback />
      </DashboardLayout>
    );
  }

  const { serviceHub, vehicles } = snapshot;
  const techById = new Map(snapshot.technicians.map((t) => [t.id, t]));
  const availableTechs = snapshot.technicians.filter((t) => t.status === 'available');

  const notifySuccess = (msg: string) => {
    setActionError(null);
    setActionSuccess(msg);
    setTimeout(() => {
      setActionSuccess((curr) => (curr === msg ? null : curr));
    }, 3500);
  };

  const ensureServiceRole = () => {
    if (!user) {
      openAuthModal();
      return false;
    }
    if (!canManageService) {
      setActionError('You are signed in as Owner. Sign in as Service or OEM to manage technicians and faults.');
      return false;
    }
    return true;
  };

  const handleActionError = (err: unknown) => {
    setActionSuccess(null);
    setActionError(err instanceof Error ? err.message : 'Action failed.');
  };

  const handleAssignClick = (vehicleId: string, vehicleName: string, faultId: string, faultTitle: string) => {
    if (!ensureServiceRole()) return;
    setSelectedFault({ vehicleId, vehicleName, faultId, faultTitle });
    setActionError(null);
    setIsAssignModalOpen(true);
  };

  const handleConfirmAssignFault = async (tech: Technician) => {
    if (!selectedFault) return;
    try {
      await assignTechnician(tech.id, {
        task: selectedFault.faultTitle,
        vehicleId: selectedFault.vehicleId,
        faultId: selectedFault.faultId,
      });
      setIsAssignModalOpen(false);
      notifySuccess(`Assigned ${tech.name} to ${selectedFault.faultTitle}.`);
    } catch (err) {
      handleActionError(err);
    }
  };

  const handleOpenTechAssign = (tech: Technician) => {
    if (!ensureServiceRole()) return;
    setSelectedTech(tech);
    setCustomTask('');
    setActionError(null);
    setIsTechAssignModalOpen(true);
  };

  const handleAssignTechToFault = async (vehicleId: string, faultId: string, faultTitle: string) => {
    if (!selectedTech) return;
    try {
      await assignTechnician(selectedTech.id, { task: faultTitle, vehicleId, faultId });
      setIsTechAssignModalOpen(false);
      notifySuccess(`Assigned ${selectedTech.name} to ${faultTitle}.`);
    } catch (err) {
      handleActionError(err);
    }
  };

  const handleAssignTechToCustomTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTech || !customTask.trim()) return;
    try {
      await assignTechnician(selectedTech.id, { task: customTask.trim() });
      setIsTechAssignModalOpen(false);
      notifySuccess(`Assigned ${selectedTech.name} to ${customTask.trim()}.`);
    } catch (err) {
      handleActionError(err);
    }
  };

  const handleAddAppointment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      openAuthModal();
      return;
    }
    const chosenVehicle = vehicles.find((v) => v.id === newApt.vehicleId);
    const vehicleName = chosenVehicle?.name || newApt.vehicle;
    if (!newApt.time.trim() || !vehicleName.trim() || !newApt.serviceType.trim()) return;

    try {
      await createAppointment({
        time: newApt.time.trim(),
        vehicle: vehicleName.trim(),
        vehicleId: chosenVehicle?.id,
        serviceType: newApt.serviceType.trim(),
        priority: newApt.priority,
      });
      setIsAddAptModalOpen(false);
      setNewApt({ ...newApt, serviceType: '', priority: 'normal' });
      notifySuccess(`Scheduled service for ${vehicleName} at ${newApt.time.trim()}.`);
    } catch (err) {
      handleActionError(err);
    }
  };

  const handleStatusChange = async (appointmentId: string, status: AppointmentStatus) => {
    if (!ensureServiceRole()) return;
    try {
      await updateAppointmentStatus(appointmentId, status);
      notifySuccess(`Appointment marked ${status}.`);
    } catch (err) {
      handleActionError(err);
    }
  };

  return (
    <DashboardLayout>
      <div className="space-y-6">
        {/* Header Section */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-bg-surface p-4 rounded-card border border-border-subtle">
          <div className="flex items-center gap-4">
            <div className="w-10 h-10 bg-accent-primary rounded-lg flex items-center justify-center">
              <span className="text-bg-primary font-bold">AI</span>
            </div>
            <div>
              <h1 className="text-xl font-bold text-text-primary leading-tight">Service Center</h1>
              <p className="text-xs text-text-secondary">
                {availableTechs.length} of {snapshot.technicians.length} technicians available
              </p>
            </div>
            <StatusBadge
              status={serviceHub.aiOnline ? 'healthy' : 'critical'}
              label={serviceHub.aiOnline ? '• ML ONLINE' : '• ML OFFLINE'}
              className="px-3 py-1 text-xs"
            />
          </div>
          <div className="flex flex-wrap gap-3">
            <div className="bg-bg-primary px-4 py-2 rounded-pill border border-border-subtle text-xs font-bold uppercase tracking-wider">
              <span className="text-text-secondary">Bays: </span>
              <span className="text-text-primary">{serviceHub.baysOccupied}/{serviceHub.baysTotal}</span>
            </div>
            <div className="bg-bg-primary px-4 py-2 rounded-pill border border-border-subtle text-xs font-bold uppercase tracking-wider">
              <span className="text-text-secondary">Open Faults: </span>
              <span className="text-text-primary">{openFaultEntries.length}</span>
            </div>
          </div>
        </div>

        {/* Helpful Auth / Role Banner */}
        {!canManageService && (
          <div className="p-3.5 rounded-card bg-bg-surface border border-border-subtle flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 text-sm text-text-secondary">
              <Lock className="w-4 h-4 text-accent-primary flex-shrink-0" />
              <span>
                {user
                  ? `Signed in as ${user.role.toUpperCase()}. Switch to Service or OEM to assign technicians, resolve faults, or update appointments.`
                  : 'View-only mode. Sign in as Service (service@rootnet.local) or OEM to manage faults, technicians, and schedule.'}
              </span>
            </div>
            <button
              type="button"
              onClick={openAuthModal}
              className="px-3.5 py-1.5 rounded-pill bg-accent-primary text-bg-primary text-xs font-bold hover:bg-opacity-90"
            >
              {user ? 'Switch Account' : 'Sign In'}
            </button>
          </div>
        )}

        {actionError && (
          <div className="p-3 rounded-lg bg-status-critical/10 border border-status-critical/30 text-status-critical text-sm font-semibold flex items-center justify-between gap-3">
            <span>{actionError}</span>
            <button type="button" onClick={() => setActionError(null)} className="text-xs underline flex-shrink-0">
              Dismiss
            </button>
          </div>
        )}

        {actionSuccess && (
          <div className="p-3 rounded-lg bg-status-healthy/10 border border-status-healthy/30 text-status-healthy text-sm font-semibold flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
            <span>{actionSuccess}</span>
          </div>
        )}

        <div className="grid grid-cols-1 xl:grid-cols-3 gap-6 items-start">
          {/* Open Faults Column */}
          <div className="flex flex-col gap-4">
            <div className="flex items-center justify-between px-1">
              <h3 className="text-text-primary font-bold text-lg">Open Faults</h3>
              <span className="text-accent-primary text-sm font-semibold">
                {openFaultEntries.length} Active
              </span>
            </div>

            <div className="space-y-4">
              {openFaultEntries.length === 0 ? (
                <div className="bg-bg-surface p-6 rounded-card border border-border-subtle text-center text-sm text-text-secondary">
                  No open faults in the queue.
                </div>
              ) : (
                openFaultEntries.map(({ vehicle, fault }) => {
                  const assignedTech = fault.assignedTechnicianId
                    ? techById.get(fault.assignedTechnicianId)
                    : undefined;
                  return (
                    <FaultCard
                      key={fault.id}
                      vehicleName={vehicle.name}
                      licensePlate={vehicle.licensePlate}
                      bay={vehicle.bay}
                      faultTitle={fault.title}
                      rootCause={fault.rootCause}
                      severity={mapSeverityToStatus(fault.severity)}
                      assignedTechnicianName={assignedTech?.name}
                      onAssign={() =>
                        handleAssignClick(vehicle.id, vehicle.name, fault.id, fault.title)
                      }
                      onRunDiagnostics={async () => {
                        if (!user) {
                          openAuthModal();
                          return;
                        }
                        try {
                          await runDiagnostics(vehicle.id);
                          notifySuccess(`ML check completed for ${vehicle.name}.`);
                        } catch (err) {
                          handleActionError(err);
                        }
                      }}
                      onResolve={async () => {
                        if (!ensureServiceRole()) return;
                        try {
                          await resolveFault(fault.id);
                          notifySuccess(`Resolved ${fault.title} on ${vehicle.name}.`);
                        } catch (err) {
                          handleActionError(err);
                        }
                      }}
                      showAssign={!assignedTech}
                    />
                  );
                })
              )}
            </div>
          </div>

          {/* Technician Status Column */}
          <div className="flex flex-col gap-4">
            <div className="flex items-center justify-between px-1">
              <h3 className="text-text-primary font-bold text-lg">Technicians</h3>
              <span className="text-xs text-text-secondary font-medium">
                {availableTechs.length} free • {snapshot.technicians.length - availableTechs.length} busy
              </span>
            </div>

            <div className="bg-bg-surface p-4 rounded-card border border-border-subtle space-y-3">
              {technicians.map((tech) => (
                <TechnicianCard
                  key={tech.id}
                  name={tech.name}
                  avatarSeed={tech.avatarSeed}
                  status={tech.status}
                  currentTask={
                    tech.currentTask || `Specialty: ${tech.specialty.replace(/_/g, ' ')}`
                  }
                  onAssign={() => handleOpenTechAssign(tech)}
                  onRelease={() => {
                    if (!ensureServiceRole()) return;
                    releaseTechnician(tech.id)
                      .then(() => notifySuccess(`${tech.name} is now available.`))
                      .catch(handleActionError);
                  }}
                />
              ))}
            </div>
          </div>

          {/* Schedule Column */}
          <div className="flex flex-col gap-4">
            <div className="flex items-center justify-between px-1 gap-2">
              <h3 className="text-text-primary font-bold text-lg">Schedule</h3>
              <button
                type="button"
                onClick={() => {
                  if (!user) {
                    openAuthModal();
                    return;
                  }
                  setActionError(null);
                  setIsAddAptModalOpen(true);
                }}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-pill bg-accent-primary text-bg-primary text-xs font-bold hover:bg-opacity-90"
              >
                <Plus className="w-3.5 h-3.5" />
                Add
              </button>
            </div>

            <div className="bg-bg-surface p-5 rounded-card border border-border-subtle space-y-4">
              <div className="flex bg-bg-primary p-1 rounded-pill border border-border-subtle gap-1">
                {(
                  [
                    { id: 'active', label: 'Active' },
                    { id: 'all', label: 'All' },
                    { id: 'completed', label: 'Completed' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setAptFilter(tab.id)}
                    className={`flex-1 py-1 rounded-pill text-xs font-bold transition-colors ${
                      aptFilter === tab.id
                        ? 'bg-accent-primary text-bg-primary'
                        : 'text-text-secondary hover:text-text-primary'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {filteredAppointments.length === 0 ? (
                <p className="text-sm text-text-secondary text-center py-6">
                  No appointments in this view.
                </p>
              ) : (
                <div className="space-y-0">
                  {filteredAppointments.map((apt) => (
                    <AppointmentCard
                      key={apt.id}
                      time={apt.time}
                      vehicle={apt.vehicle}
                      serviceType={apt.serviceType}
                      status={apt.status}
                      priority={apt.priority}
                      createdByAgent={apt.createdByAgent}
                      technicianName={apt.technicianId ? techById.get(apt.technicianId)?.name : undefined}
                      onStatusChange={(next) => void handleStatusChange(apt.id, next)}
                    />
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Assign Technician to Fault Modal */}
      <Modal isOpen={isAssignModalOpen} onClose={() => setIsAssignModalOpen(false)} title="Assign Technician">
        <div className="space-y-4">
          <p className="text-text-secondary text-sm">
            Pick an available technician for{' '}
            <strong className="text-text-primary">{selectedFault?.faultTitle}</strong>
            {selectedFault?.vehicleName ? ` (${selectedFault.vehicleName})` : ''}.
          </p>
          {availableTechs.length === 0 ? (
            <p className="text-status-warning text-sm font-semibold">
              No technicians are free right now. Release a busy technician first.
            </p>
          ) : (
            <div className="space-y-2">
              {availableTechs.map((tech) => (
                <button
                  key={tech.id}
                  type="button"
                  onClick={() => void handleConfirmAssignFault(tech)}
                  className="w-full flex items-center justify-between p-4 bg-bg-primary rounded-xl border border-border-subtle hover:border-accent-primary transition-colors text-left"
                >
                  <div>
                    <span className="text-text-primary font-bold block">{tech.name}</span>
                    <span className="text-xs text-text-secondary">
                      Specialty: {tech.specialty.replace(/_/g, ' ')}
                    </span>
                  </div>
                  <span className="text-accent-primary text-xs font-bold px-3 py-1 bg-accent-primary/10 rounded-pill">
                    Assign
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      </Modal>

      {/* Assign Selected Technician to a Fault or Task Modal */}
      <Modal
        isOpen={isTechAssignModalOpen}
        onClose={() => setIsTechAssignModalOpen(false)}
        title={`Assign ${selectedTech?.name || 'Technician'}`}
      >
        <div className="space-y-4">
          {openFaultEntries.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-bold uppercase tracking-wider text-text-secondary">
                Open Faults
              </p>
              {openFaultEntries.map(({ vehicle, fault }) => (
                <button
                  key={fault.id}
                  type="button"
                  onClick={() => void handleAssignTechToFault(vehicle.id, fault.id, fault.title)}
                  className="w-full flex items-center justify-between p-3.5 bg-bg-primary rounded-xl border border-border-subtle hover:border-accent-primary transition-colors text-left"
                >
                  <div>
                    <span className="text-sm font-bold text-text-primary block">{fault.title}</span>
                    <span className="text-xs text-text-secondary">
                      {vehicle.name} ({vehicle.licensePlate})
                    </span>
                  </div>
                  <span className="text-accent-primary text-xs font-bold">Assign</span>
                </button>
              ))}
            </div>
          )}

          <form onSubmit={(e) => void handleAssignTechToCustomTask(e)} className="space-y-3 pt-2 border-t border-border-subtle">
            <label className="block text-xs font-bold uppercase tracking-wider text-text-secondary">
              Or Assign Custom Task
            </label>
            <input
              type="text"
              value={customTask}
              onChange={(e) => setCustomTask(e.target.value)}
              placeholder="e.g. Tire Rotation"
              required
              className="w-full bg-bg-primary border border-border-subtle rounded-lg px-3.5 py-2.5 text-sm text-text-primary focus:outline-none focus:border-accent-primary"
            />
            <button
              type="submit"
              className="w-full bg-accent-primary text-bg-primary font-bold py-2.5 rounded-pill text-sm hover:bg-opacity-90"
            >
              Assign Task
            </button>
          </form>
        </div>
      </Modal>

      {/* Add Appointment Modal */}
      <Modal isOpen={isAddAptModalOpen} onClose={() => setIsAddAptModalOpen(false)} title="Add Appointment">
        <form onSubmit={(e) => void handleAddAppointment(e)} className="space-y-4">
          <div>
            <label className="block text-text-secondary text-xs font-bold uppercase tracking-wider mb-1.5">
              Vehicle
            </label>
            <select
              value={newApt.vehicleId}
              onChange={(e) => {
                const v = vehicles.find((item) => item.id === e.target.value);
                setNewApt({
                  ...newApt,
                  vehicleId: e.target.value,
                  vehicle: v?.name || newApt.vehicle,
                });
              }}
              className="w-full bg-bg-primary border border-border-subtle rounded-lg px-4 py-3 text-text-primary text-sm focus:outline-none focus:border-accent-primary"
            >
              {vehicles.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name} ({v.licensePlate})
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-text-secondary text-xs font-bold uppercase tracking-wider mb-1.5">
                Time
              </label>
              <input
                type="text"
                placeholder="e.g. 03:00 PM"
                value={newApt.time}
                onChange={(e) => setNewApt({ ...newApt, time: e.target.value })}
                className="w-full bg-bg-primary border border-border-subtle rounded-lg px-4 py-2.5 text-sm text-text-primary focus:outline-none focus:border-accent-primary"
                required
              />
            </div>
            <div>
              <label className="block text-text-secondary text-xs font-bold uppercase tracking-wider mb-1.5">
                Priority
              </label>
              <select
                value={newApt.priority}
                onChange={(e) =>
                  setNewApt({ ...newApt, priority: e.target.value as 'normal' | 'high' | 'urgent' })
                }
                className="w-full bg-bg-primary border border-border-subtle rounded-lg px-4 py-2.5 text-sm text-text-primary focus:outline-none focus:border-accent-primary"
              >
                <option value="normal">Normal</option>
                <option value="high">High</option>
                <option value="urgent">Urgent</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-text-secondary text-xs font-bold uppercase tracking-wider mb-1.5">
              Service Type
            </label>
            <input
              type="text"
              placeholder="e.g. Battery Inspection"
              value={newApt.serviceType}
              onChange={(e) => setNewApt({ ...newApt, serviceType: e.target.value })}
              className="w-full bg-bg-primary border border-border-subtle rounded-lg px-4 py-3 text-sm text-text-primary focus:outline-none focus:border-accent-primary"
              required
            />
          </div>
          <button
            type="submit"
            className="w-full bg-accent-primary text-bg-primary font-bold py-3 rounded-pill hover:bg-opacity-90 transition-opacity"
          >
            Schedule Appointment
          </button>
        </form>
      </Modal>
    </DashboardLayout>
  );
};

export default ServiceCenter;
