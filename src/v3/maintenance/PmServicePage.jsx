// One preventive service on the PC (6 Dec 2026, migration 113): the desk sees the checklist results, or ticks it for a mechanic.
import { useParams } from 'react-router-dom';
import { PageHeader } from '../components/ui';
import { useMaintenancePermissions } from './maintenanceShared';
import { PmServiceDetail } from './pmShared';

export default function PmServicePage() {
    const { id } = useParams();
    const perms = useMaintenancePermissions();
    return (
        <div className="max-w-3xl">
            <PageHeader title="Preventive service" />
            {perms.user_id !== undefined && <PmServiceDetail id={id} perms={perms} />}
        </div>
    );
}
