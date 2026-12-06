// A maintenance job on the desk PC (6 Dec 2026).
import { useParams } from 'react-router-dom';
import { PageHeader } from '../components/ui';
import JobDetail from './JobDetail';
import { useMaintenancePermissions, useLookups } from './maintenanceShared';

export default function JobPage() {
    const { id } = useParams();
    const perms = useMaintenancePermissions();
    const [lookups] = useLookups();
    return (
        <div className="max-w-4xl">
            <PageHeader title="Maintenance job" subtitle="Reported → given to a mechanic → started → repaired → the supervisor confirms it runs." />
            {perms.user_id !== undefined && <JobDetail id={id} perms={perms} lookups={lookups} />}
        </div>
    );
}
