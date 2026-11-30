// 30 Nov 2026: the HR portal moved to Version 3.0 — HR data (employees, attendance, shifts) is a shared master written only
// from 3.0 (owner chose "Make HR data a shared master"). 2.0's HR pages stay to look at; their changes are made in 3.0.
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';

export default function MovedTo3Banner({ to, what }) {
    return (
        <div className="mb-6 flex flex-col sm:flex-row sm:items-center gap-3 rounded-2xl border-2 border-indigo-200 bg-indigo-50 px-5 py-4">
            <div className="flex-1">
                <p className="font-extrabold text-indigo-900">{what} has moved to Version 3.0</p>
                <p className="text-sm text-indigo-800">Imports, shifts and punch fixes are now done in 3.0 → People. This page shows the data; changes here are switched off.</p>
            </div>
            <Link to={to} className="inline-flex items-center justify-center gap-1 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-indigo-700">Open in 3.0 <ArrowRight size={16} /></Link>
        </div>
    );
}
