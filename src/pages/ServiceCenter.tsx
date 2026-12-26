import React, { useMemo, useState } from 'react';
import { Plus } from 'lucide-react';
import { DashboardLayout } from '../layouts/DashboardLayout';
import { StatusBadge } from '../components/StatusBadge';
import { FaultCard } from '../components/FaultCard';
import { TechnicianCard } from '../components/TechnicianCard';
import { AppointmentCard } from '../components/AppointmentCard';
import { Modal } from '../components/Modal';
import { RealtimeFallback } from '../components/RealtimeFallback';
import { useRealtime } from '../context/useRealtime';
import { mapSeverityToStatus } from '../utils/severity';

export const ServiceCenter: React.FC = () => {
  const {
    snapshot,
    searchQuery,
    assignTechnician,
    releaseTechnician,
    runDiagnostics,
    createAppointment,
  } = useRealtime();

  const [isAssignModalOpen, setIsAssignModalOpen] = useState(false);
  const [selectedFault, setSelectedFault] = useState<{
    vehicleId?: string;
    faultId?: string;
    faultTitle: string;
  } | null>(null);

  const [isAddAptModalOpen, setIsAddAptModalOpen] = useState(false);
  const [newApt, setNewApt] = useState({ time: '', vehicle: '', serviceType: '' });
  const [actionError, setActionError] = useState<string | null>(null);

  const q = searchQuery.trim().toLowerCase();

  const faultyVehicles = useMemo(() => {
    if (!snapshot) return [];
    return snapshot.vehicles.filter((v) => {
      if (v.faults.length === 0) return false;
      if (!q) return true;
      return (
        v.name.toLowerCase().includes(q) ||
        v.licensePlate.toLowerCase().includes(q) ||
        v.faults.some((f) => f.title.toLowerCase().includes(q))
      );
    });
  }, [snapshot, q]);

  const technicians = useMemo(() => {
    if (!snapshot) return [];
    if (!q) return snapshot.technicians;
    return snapshot.technicians.filter(
      (t) =>
        t.name.toLowerCase().includes(q) ||
        (t.currentTask?.toLowerCase().includes(q) ?? false)
    );
  }, [snapshot, q]);

  if (!snapshot) {
    return (
      <DashboardLayout>
        <RealtimeFallback />
      </DashboardLayout>
    );
  }

  const { appointments, serviceHub } = snapshot;

  const techById = new Map(snapshot.technicians.map((t) => [t.id, t]));

  const handleAssignClick = (vehicleId: string, faultId: string, faultTitle: string) => {
    setSelectedFault({ vehicleId, faultId, faultTitle });
    setActionError(null);
    setIsAssignModalOpen(true);
  };

  const handleConfirmAssign = async (techId: string) => {
    try {
      await assignTechnician(techId, {
        task: selectedFault?.faultTitle,
        vehicleId: selectedFault?.vehicleId,
        faultId: selectedFault?.faultId,
      });
      setIsAssignModalOpen(false);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to assign technician');
    }
  };

  const handleAddAppointment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newApt.time || !newApt.vehicle || !newApt.serviceType) return;
    try {
      await createAppointment({
        time: newApt.time,
        vehicle: newApt.vehicle,
        serviceType: newApt.serviceType,
      });
      setIsAddAptModalOpen(false);
      setNewApt({ time: '', vehicle: '', serviceType: '' });
      setActionError(null);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to schedule appointment');
    }
  };

  return (
    <DashboardLayout>
      <div className="space-y-8">

        {/* Header Section */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-bg-surface p-4 rounded-card border border-border-subtle">
          <div className="flex items-center gap-4">
            <div className="w-10 h-10 bg-accent-primary rounded-lg flex items-center justify-center">
              <span className="text-bg-primary font-bold">AI</span>
            </div>
            <h1 className="text-xl font-bold text-text-primary hidden md:block">Service Hub</h1>
            <StatusBadge
              status={serviceHub.aiOnline ? 'healthy' : 'critical'}
              label={serviceHub.aiOnline ? '• AI ONLINE' : '• AI OFFLINE'}
              className="px-3 py-1 text-sm bg-status-healthy/20 border-status-healthy/40"
            />
          </div>
          <div className="flex gap-3">
            <div className="bg-bg-primary px-4 py-2 rounded-pill border border-border-subtle text-xs font-bold uppercase tracking-wider">
              <span className="text-text-secondary">Bays: </span>
              <span className="text-text-primary">{serviceHub.baysOccupied}/{serviceHub.baysTotal}</span>
            </div>
            <div className="bg-bg-primary px-4 py-2 rounded-pill border border-border-subtle text-xs font-bold uppercase tracking-wider">
              <span className="text-text-secondary">Parts: </span>
              <span className="text-text-primary">{serviceHub.partsPending} Pending</span>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">

          {/* Critical Faults Column */}
          <div className="flex flex-col gap-4">
            <div className="flex items-center justify-between px-1">
              <h3 className="text-text-primary font-bold text-lg">Critical Faults</h3>
              <span className="text-status-healthy text-sm font-semibold">
                {faultyVehicles.reduce((acc, v) => acc + v.faults.length, 0)} Detected
              </span>
            </div>

            <div className="space-y-4">
              {faultyVehicles.map((vehicle) =>
                vehicle.faults.map((fault) => {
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
                      severity={mapSeverityToStatus(fault.severity)}
                      assignedTechnicianName={assignedTech?.name}
                      onAssign={() => handleAssignClick(vehicle.id, fault.id, fault.title)}
                      onRunDiagnostics={() => runDiagnostics(vehicle.id)}
                      showAssign={fault.severity === 'critical' && !assignedTech}
                    />
                  );
                })
              )}
            </div>
          </div>

          {/* Technician Status Column */}
          <div className="flex flex-col gap-4">
            <div className="flex items-center justify-between px-1">
              <h3 className="text-text-primary font-bold text-lg">Technician Status</h3>
            </div>

            <div className="space-y-4">
              {technicians.map((tech) => (
                <TechnicianCard
                  key={tech.id}
                  name={tech.name}
                  avatarSeed={tech.avatarSeed}
                  status={tech.status}
                  currentTask={tech.currentTask}
                  onAssign={() => {
                    setSelectedFault({ faultTitle: 'General Maintenance' });
                    setActionError(null);
                    setIsAssignModalOpen(true);
                  }}
                  onRelease={() => void releaseTechnician(tech.id)}
                />
              ))}
            </div>
          </div>

          {/* Schedule Column */}
          <div className="flex flex-col gap-4">
            <div className="flex items-center justify-between px-1">
              <h3 className="text-text-primary font-bold text-lg">Schedule (Today)</h3>
            </div>

            <div className="bg-bg-surface p-6 rounded-card border border-border-subtle h-full relative">
              <div className="space-y-0">
                {appointments.map((apt) => (
                  <AppointmentCard
                    key={apt.id}
                    time={apt.time}
                    vehicle={apt.vehicle}
                    serviceType={apt.serviceType}
                    status={apt.status}
                  />
                ))}
              </div>

              <button
                onClick={() => {
                  setActionError(null);
                  setIsAddAptModalOpen(true);
                }}
                className="absolute -bottom-4 left-1/2 transform -translate-x-1/2 w-10 h-10 rounded-full bg-accent-primary text-bg-primary flex items-center justify-center hover:bg-opacity-90 transition-opacity border-4 border-bg-primary"
              >
                <Plus className="w-6 h-6" />
              </button>
            </div>
          </div>

        </div>
      </div>

      {/* Modals */}
      <Modal isOpen={isAssignModalOpen} onClose={() => setIsAssignModalOpen(false)} title="Assign Technician">
        <div className="space-y-4">
          <p className="text-text-secondary text-sm mb-4">
            Select an available technician to assign to {selectedFault?.faultTitle}.
          </p>
          {actionError && <p className="text-status-critical text-sm font-semibold">{actionError}</p>}
          {snapshot.technicians.filter((t) => t.status === 'available').length === 0 ? (
            <p className="text-status-warning text-sm font-semibold">No available technicians.</p>
          ) : (
            <div className="space-y-2">
              {snapshot.technicians
                .filter((t) => t.status === 'available')
                .map((tech) => (
                  <button
                    key={tech.id}
                    onClick={() => void handleConfirmAssign(tech.id)}
                    className="w-full flex items-center justify-between p-4 bg-bg-primary rounded-xl border border-border-subtle hover:border-accent-primary transition-colors text-left"
                  >
                    <span className="text-text-primary font-bold">{tech.name}</span>
                    <span className="text-accent-primary text-xs font-bold px-3 py-1 bg-accent-primary/10 rounded-pill">Assign</span>
                  </button>
                ))}
            </div>
          )}
        </div>
      </Modal>

      <Modal isOpen={isAddAptModalOpen} onClose={() => setIsAddAptModalOpen(false)} title="Add Appointment">
        <form onSubmit={(e) => void handleAddAppointment(e)} className="space-y-4">
          {actionError && <p className="text-status-critical text-sm font-semibold">{actionError}</p>}
          <div>
            <label className="block text-text-secondary text-xs font-bold uppercase tracking-wider mb-2">Time</label>
            <input
              type="text"
              placeholder="e.g. 03:00 PM"
              value={newApt.time}
              onChange={(e) => setNewApt({ ...newApt, time: e.target.value })}
              className="w-full bg-bg-primary border border-border-subtle rounded-lg px-4 py-3 text-text-primary focus:outline-none focus:border-accent-primary transition-colors"
              required
            />
          </div>
          <div>
            <label className="block text-text-secondary text-xs font-bold uppercase tracking-wider mb-2">Vehicle</label>
            <input
              type="text"
              placeholder="e.g. Tesla Model 3"
              value={newApt.vehicle}
              onChange={(e) => setNewApt({ ...newApt, vehicle: e.target.value })}
              className="w-full bg-bg-primary border border-border-subtle rounded-lg px-4 py-3 text-text-primary focus:outline-none focus:border-accent-primary transition-colors"
              required
            />
          </div>
          <div>
            <label className="block text-text-secondary text-xs font-bold uppercase tracking-wider mb-2">Service Type</label>
            <input
              type="text"
              placeholder="e.g. Tire Rotation"
              value={newApt.serviceType}
              onChange={(e) => setNewApt({ ...newApt, serviceType: e.target.value })}
              className="w-full bg-bg-primary border border-border-subtle rounded-lg px-4 py-3 text-text-primary focus:outline-none focus:border-accent-primary transition-colors"
              required
            />
          </div>
          <button type="submit" className="w-full bg-accent-primary text-bg-primary font-bold py-3 rounded-pill hover:bg-opacity-90 transition-opacity mt-4">
            Schedule Appointment
          </button>
        </form>
      </Modal>

    </DashboardLayout>
  );
};

export default ServiceCenter;
