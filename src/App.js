import React from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';

// --- LAYOUTS & PROTECTORS ---
import AdminLayout from './shared/AdminLayout';
import StoreManagerLayout from './shared/StoreManagerLayout';
import ProductionManagerLayout from './shared/ProductionManagerLayout';
import ProtectedRoute from './shared/ProtectedRoute'; 
import RetiredV2Guard from './shared/RetiredV2Guard';
import AdminProtectedRoute from './shared/AdminProtectedRoute';
import StoreManagerProtectedRoute from './shared/StoreManagerProtectedRoute';
import ProductionManagerProtectedRoute from './shared/ProductionManagerProtectedRoute';
import InitialRedirect from './shared/InitialRedirect';
import RedirectWithParams from './shared/RedirectWithParams';
import TrimKitLinkResolver from './shared/TrimKitLinkResolver';
import CuttingPortalLayout from './shared/CuttingPortalLayout'; // New
import CuttingOperatorProtectedRoute from './shared/CuttingOperatorProtectedRoute'; // New
import LineLoaderProtectedRoute from './shared/LineLoaderProtectedRoute'; // New
import LineLoaderLayout from './shared/LineLoaderLayout'; // New  
import CheckingPortalLayout from './shared/CheckingPortalLayout';
import CheckingUserProtectedRoute from './shared/CheckingUserProtectedRoute';
import UniversalCheckerLayout from './shared/UniversalCheckerLayout';

import InitializationPortalLayout from './shared/InitialisationPortalLayout'; 
import InitializationPortalProtectedRoute from './shared/InitialisationPortalProtectedRoute';
import PreparationManagerProtectedRoute from './shared/PreperationManagerProtectedRoute';
import PreparationUnloadProtectedRoute from './shared/PreparationUnloadProtectedRoute';
import SewingPartProtectedRoute from './shared/SewingPartProtectedRoute'; 
import SewingManagerLayout from './shared/SewingManagerLayout';
import SewingManagerProtectedRoute from './shared/SewingManagerProtectedRoute'; 
import GarmentLayout from './shared/GarmentLayout';
import AssemblyProtectedRoute from './shared/AssemblyProtectedRoute'; 
import AccountsLayout from './shared/AccountsLayout';
import SalesAccessProtectedRoute from './shared/SalesAccessProtectedRoute'; // <--- NEW IMPORT


// --- PUBLIC PAGES ---
import LoginPage from './login/LoginPage';
import AuthCallbackPage from './login/AuthCallbackPage';
import UnauthorizedPage from './login/UnauthorizedPage';

// --- MODULE PAGES ---
import ValidationUserProtectedRoute from './shared/ValidationUserProtectedRoute';
import ValidationPortalLayout from './shared/ValidationPortalLayout';
import PreparationManagerLayout from './shared/PreperationManagerLayout';
import PreparationUnloadLayout from './shared/PreparationUnloadLayout'; 
import SewingPartLayout from './shared/SewingPartLayout';
// import AssemblyDashboardPage from './modules/sewing_portal/AssemblyDashboardPage';
//import SalesOrderListPage from './modules/accounts/sales/SalesOrderListPage';

import MechanicsLayout from './shared/MechanicsLayout';
import MechanicsProtectedRoute from './shared/MechanicsProtectedRoute';



import FabricStoreLayout from './shared/FabricStoreLayout';
import FabricStoreProtectedRoute from './shared/FabricStoreProtectedRoute';

import DispatchLayout from './shared/DispatchLayout';
import DispatchProtectedRoute from './shared/DispatchProtectedRoute';


import MerchandiserProtectedRoute from './shared/MerchandiserProtectedRoute';
import MerchandiserLayout from './shared/MerchandiserLayout';

import PurchaseDepartmentProtectedRoute from './shared/PurchaseDepartmentProtectedRoute';
import PurchaseDepartmentLayout from './shared/PurchaseDepartmentLayout';




import HRProtectedRoute from './shared/HRProtectedRoute'; // Restrict to 'hr_manager', 'factory_admin'


//  ... line manager imports ...


import ReceiverProtectedRoute from './shared/ReceiverProtectedRoute';
import ReceiverLayout from './shared/ReceiverLayout';







// Trim Loss (lost trim) exception
import TrimLossProtectedRoute from './shared/TrimLossProtectedRoute';
import TrimLossLayout from './shared/TrimLossLayout';

// QA Portal (QC analytics + Final QC pre-dispatch inspection)
import QaPortalProtectedRoute from './shared/QaPortalProtectedRoute';
import QaPortalLayout from './shared/QaPortalLayout';
import { OfflineBanner } from './shared/NetworkStatus';
import lazyPage, { registerPrefetchGroups } from './shared/lazyPage';

// ─── Pages load on demand (see shared/lazyPage.jsx) ───────────────────────────

const KitPickupQueuePage = lazyPage(() => import('./modules/trim_kits/KitPickupQueuePage'));
const KitOrderPage = lazyPage(() => import('./modules/trim_kits/KitOrderPage'));
const KitHistoryPage = lazyPage(() => import('./modules/trim_kits/KitHistoryPage'));
const WorkstationsPage = lazyPage(() => import('./modules/workstations/WorkstationsPage'));
const WorkstationTypesPage = lazyPage(() => import('./modules/workstations/WorkstationTypesPage'));
const PiecePartsPage = lazyPage(() => import('./modules/products/PiecePartsPage'));
const PortalManagementPage = lazyPage(() => import('./modules/portals/PortalManagementPage'));  // New
const LineLoaderDashboardPage = lazyPage(() => import('./modules/line_loader/LineLoaderDashboardPage'));  // New
const PublicWorkstationScorecardPage = lazyPage(() => import('./modules/public/PublicWorkstationScorecardPage'));
const CompanyProfilePage = lazyPage(() => import('./modules/admin/CompanyProfilePage'));
const TrimClustersPage = lazyPage(() => import('./modules/admin/TrimClustersPage'));
const DefectCodeLineTypePage = lazyPage(() => import('./modules/admin/DefectCodeLineTypePage'));
const QCAnalyticsDashboard = lazyPage(() => import('./modules/admin/QCAnalyticsDashboard'));
const UserManagementPage = lazyPage(() => import('./modules/users/UserManagementPage'));
const SupplierManagementPage = lazyPage(() => import('./modules/suppliers/SupplierManagementPage'));
const CustomerManagementPage = lazyPage(() => import('./modules/admin/CustomerManagementPage'));
const SizesPage = lazyPage(() => import('./modules/admin/SizesPage'));
const TrimsDashboardPage = lazyPage(() => import('./modules/trims/TrimsDashboardPage'));
const ProductionLinesPage = lazyPage(() => import('./modules/production/ProductionLinesPage'));
const FabricColorsPage = lazyPage(() => import('./modules/colors/FabricColorsPage'));
const FabricTypesPage = lazyPage(() => import('./modules/fabric/FabricTypesPage'));
const TrimItemsPage = lazyPage(() => import('./modules/trims/TrimItemsPage'));
const TrimItemVariantsPage = lazyPage(() => import('./modules/trims/TrimItemVariantsPage'));
const ProductManagementPage = lazyPage(() => import('./modules/products/ProductManagementPage'));
const ProductBrandsPage = lazyPage(() => import('./modules/products/ProductBrandsPage'));
const ProductTypesPage = lazyPage(() => import('./modules/products/ProductTypesPage'));
const ProductionLineTypesPage = lazyPage(() => import('./modules/production/ProductionLineTypesPage'));
const CuttingDashboardPage = lazyPage(() => import('./modules/cutting_portal/CuttingDashboardPage'));  // New
const FactoryLayoutPlannerPage = lazyPage(() => import('./modules/production/FactoryLayoutPlannerPage'));
const TrimManagementPage = lazyPage(() => import('./modules/store_manager/TrimManagementPage'));
const TrimOrdersPage = lazyPage(() => import('./modules/store_manager/TrimOrdersPage'));
const TrimOrderDetailPage = lazyPage(() => import('./modules/store_manager/TrimOrderDetailPage'));
const ValidationDashboardPage = lazyPage(() => import('./modules/validation_portal/ValidationDashboardPage'));
const CheckingWorkstationDashboardPage = lazyPage(() => import('./modules/checking_portal/CheckingWorkstationDashboardPage'));
const NumberingWorkstationDashboardPage = lazyPage(() => import('./modules/numbering_portal/NumberingWorkstationDashboardPage'));
const InitializationDashboardPortalPage = lazyPage(() => import('./modules/initialisation_portal/InitializationDashboardPortalPage'));
const AlterPiecesDashboardPage = lazyPage(() => import('./modules/initialisation_portal/AlterPiecesDashboardPage'));
const MaterialReplacementsPage = lazyPage(() => import('./modules/initialisation_portal/MaterialReplacementsPage'));
const ReadyToLoadPage = lazyPage(() => import('./modules/initialisation_portal/ReadyToLoadPage'));
const NumberingBatchDetailsPage = lazyPage(() => import('./modules/numbering_portal/NumberingBatchDetailsPage'));
const PreparationManagerDashboardPage = lazyPage(() => import('./modules/preparation_portal/PreparationManagerDashboardPage'));
const BatchCuttingDetailsPage = lazyPage(() => import('./modules/cutting_portal/BatchCuttingDetailsPage'));
const LabelPrintQueuePage = lazyPage(() => import('./modules/label_printing/LabelPrintQueuePage'));
const LabelPrinterSetupPage = lazyPage(() => import('./modules/label_printing/LabelPrinterSetupPage'));
const CreateProductionBatchForm = lazyPage(() => import('./modules/production/CreateProductionBatchForm'));  // Assuming this exists for creating new batches
const WorkstationManagement = lazyPage(() => import('./modules/workstations/WorkstationManagement'));
const PreparationUnloadDashboardPage = lazyPage(() => import('./modules/preparation_portal/PreparationUnloadDashboard'));
const AssetManagementPage = lazyPage(() => import('./modules/asset/AssetManagementPage'));
const SewingPartDashboardPage = lazyPage(() => import('./modules/sewing_portal/SewingPartDashboardPage'));
const SewingManagerDashboardPage = lazyPage(() => import('./modules/sewing_portal/SewingManagerDashboardPage'));
const OverridePasswordPage = lazyPage(() => import('./modules/sewing_portal/OverridePasswordPage'));
const TrimOrderSummaryPage = lazyPage(() => import('./modules/store_manager/TrimOrderSummaryPage'));
const NumberingCheckerSummaryPage = lazyPage(() => import('./modules/numbering_portal/NumberingCheckerSummaryPage'));
const SewingMachineComplaintPage = lazyPage(() => import('./modules/asset/SewingMachineComplaintPage'));
const CuttingManagerReportPage = lazyPage(() => import('./modules/initialisation_portal/CuttingManagerReportPage'));
const CreateSalesOrder = lazyPage(() => import('./modules/accounts/sales/CreateSalesOrder'));
const ProductionWorkflowDashboard = lazyPage(() => import('./modules/production/ProductionWorkflowDashboard'));
const ProductionCapacityDashboard = lazyPage(() => import('./modules/production/ProductionCapacityDashboard'));
const SalesOrderListPage = lazyPage(() => import('./modules/accounts/sales/SalesOrderListPage'));
const CuttingDailyReportPage = lazyPage(() => import('./modules/initialisation_portal/CuttingDailyReportPage'));
const InterliningManagerPage = lazyPage(() => import('./modules/initialisation_portal/InterliningManagerPage'));
const FabricRollManagementPage = lazyPage(() => import('./modules/accounts/purchase/FabricIntakeForm'));
const PurchaseInvoicesPage = lazyPage(() => import('./modules/accounts/purchase/PurchaseInvoicesPage'));
const MechanicsDashboardPage = lazyPage(() => import('./modules/mechanics/MechanicsDashboardPage'));
const AdminMaintenanceDashboard = lazyPage(() => import('./modules/admin/AdminMaintenanceDashboard'));
const MaintenanceSchedulePage = lazyPage(() => import('./modules/maintenance/MaintenanceSchedulePage'));
const SparePartsPage = lazyPage(() => import('./modules/store_manager/SparePartsPage'));
const GeneralItemsPage = lazyPage(() => import('./modules/store_manager/GeneralItemsPage'));
const GeneralItemsMasterPage = lazyPage(() => import('./modules/admin/GeneralItemsMasterPage'));
const SparesAnalyticsPage = lazyPage(() => import('./modules/store_manager/SparesAnalyticsPage'));
const TrimReservationsPage = lazyPage(() => import('./modules/store_manager/TrimReservationsPage'));
const SupplierColorCodesPage = lazyPage(() => import('./modules/store_manager/SupplierColorCodesPage'));
const TrimStockLedgerPage = lazyPage(() => import('./modules/store_manager/TrimStockLedgerPage'));
const FabricRollsPage = lazyPage(() => import('./modules/fabric_store/FabricRollsPage'));
const FabricInwardsPage = lazyPage(() => import('./modules/fabric_store/FabricInwardsPage'));
const DispatchDashboardPage = lazyPage(() => import('./modules/depatch_portal/DispatchDashboardPage'));
const DispatchReceiptsPage = lazyPage(() => import('./modules/depatch_portal/DispatchReceiptsPage'));
const DispatchJobWorkPage = lazyPage(() => import('./modules/depatch_portal/DispatchJobWorkPage'));
const AccountsJobWorkPage = lazyPage(() => import('./modules/accounts/JobWorkPage'));
const SparesIssuanceDashboard = lazyPage(() => import('./modules/store_manager/SparesIssuanceDashboard'));
const BomDashboardPage = lazyPage(() => import('./modules/merchandiser/BomDashboardPage'));
const BomFormPage = lazyPage(() => import('./modules/merchandiser/BomFormPage'));
const GarmentMeasurementChartPage = lazyPage(() => import('./modules/merchandiser/GarmentMeasurementChartPage'));
const MerchandiserPlanningPage = lazyPage(() => import('./modules/merchandiser/MerchandiserPlanningPage'));
const ReleaseRecommendationsPage = lazyPage(() => import('./modules/merchandiser/ReleaseRecommendationsPage'));
const RequirementsPage = lazyPage(() => import('./modules/purchase_department/RequirementsPage'));
const RaiseRequirementPage = lazyPage(() => import('./modules/purchase_department/RaiseRequirementPage'));
const OrdersPage = lazyPage(() => import('./modules/purchase_department/OrdersPage'));
const TrimsLedgerPage = lazyPage(() => import('./modules/purchase_department/TrimsLedgerPage'));
const PurchaseFlowPage = lazyPage(() => import('./modules/purchase_department/PurchaseFlowPage'));
const InwardsPage = lazyPage(() => import('./modules/purchase_department/InwardsPage'));
const GrnInvoiceByDatePage = lazyPage(() => import('./modules/purchase_department/GrnInvoiceByDatePage'));
// 1 Dec 2026: the 2.0 HR portal is taken down — every HR page (and the dispatch portal's attendance) shows where it went in 3.0.
const HrPortalMovedPage = lazyPage(() => import('./modules/hr_portal/HrPortalMovedPage'));
const ProductionCostingDashboard = lazyPage(() => import('./modules/production/ProductionCostingDashboard'));
const LineStaffCostingPage = lazyPage(() => import('./modules/lineManager/LineStaffCostingPage'));
const OutputLogsPage = lazyPage(() => import('./modules/lineManager/OutputLogsPage'));
const ProductionSettingsPage = lazyPage(() => import('./modules/production/ProductionSettingsPage'));
const ProductionTargetPage = lazyPage(() => import('./modules/production/ProductionTargetPage'));
const ScoreboardPage = lazyPage(() => import('./modules/production/ScoreboardPage'));
const ScorecardDetailedPage = lazyPage(() => import('./modules/production/ScorecardDetailedPage'));
const BomApprovalPage = lazyPage(() => import('./modules/production/BomApprovalPage'));
const JobWorkDashboardPage = lazyPage(() => import('./modules/production_manager/JobWorkDashboardPage'));
const ReceiverDashboardPage = lazyPage(() => import('./modules/receiver/ReceiverDashboardPage'));
const AdminLineConfigPage = lazyPage(() => import('./modules/asset/AdminLineConfigPage'));
const UniversalWorkstationDashboard = lazyPage(() => import('./modules/Universal/UniversalWorkstationDashboard'));
const GarmentProcessingPortal = lazyPage(() => import('./modules/garment_checker/GarmentProcessingPortal'));
const GarmentMonitor = lazyPage(() => import('./modules/garment_checker/GarmentMonitor'));
const ProductionAnalyticsDashboard = lazyPage(() => import('./modules/management/FactoryLineControlBoard'));
const TrimLossRegisterPage = lazyPage(() => import('./modules/trim_loss/TrimLossRegisterPage'));
const CaseDetailPage = lazyPage(() => import('./modules/trim_loss/CaseDetailPage'));
const HrRecoveryQueuePage = lazyPage(() => import('./modules/trim_loss/HrRecoveryQueuePage'));
const FinalQcRegisterPage = lazyPage(() => import('./modules/final_qc/FinalQcRegisterPage'));
const FinalQcDetailPage = lazyPage(() => import('./modules/final_qc/FinalQcDetailPage'));
const LiveQcTrackingPage = lazyPage(() => import('./modules/qc_live/LiveQcTrackingPage'));
const MyBugReportsPage = lazyPage(() => import('./modules/bug_reports/MyBugReportsPage'));
const BugReportDetailPage = lazyPage(() => import('./modules/bug_reports/BugReportDetailPage'));
const BugReportAdminDashboardPage = lazyPage(() => import('./modules/bug_reports/BugReportAdminDashboardPage'));

// ─── Version 3.0 (built portal by portal; see backend docs/VERSION_3_OVERVIEW.md) ───
const V3Layout = lazyPage(() => import('./v3/V3Layout'));
const V3HomePage = lazyPage(() => import('./v3/masters/V3HomePage'));
const V3GarmentColoursPage = lazyPage(() => import('./v3/masters/GarmentColoursPage'));
const V3TrimSettingsPage = lazyPage(() => import('./v3/masters/TrimSettingsPage'));
const V3TrimTypesPage = lazyPage(() => import('./v3/masters/TrimTypesPage'));
const V3TrimItemsPage = lazyPage(() => import('./v3/masters/TrimItemsPage'));
const V3OpeningStockPage = lazyPage(() => import('./v3/masters/OpeningStockPage'));
const V3FabricItemsPage = lazyPage(() => import('./v3/masters/FabricItemsPage'));
const V3FabricStockPage = lazyPage(() => import('./v3/masters/FabricStockPage'));
const V3StylesPage = lazyPage(() => import('./v3/styles/StylesPage'));
const V3StyleDetailPage = lazyPage(() => import('./v3/styles/StyleDetailPage'));
const V3StageTypesPage = lazyPage(() => import('./v3/styles/StageTypesPage'));
const V3BomPage = lazyPage(() => import('./v3/boms/BomPage'));
const V3TrimCardDesignerPage = lazyPage(() => import('./v3/boms/TrimCardDesignerPage'));
const V3ApprovalsPage = lazyPage(() => import('./v3/tracker/ApprovalsPage'));
const V3OrderRedirectPage = lazyPage(() => import('./v3/orders/OrderTabs').then(m => ({ default: m.OrderRedirectPage })));
const V3BomApprovalsPage = lazyPage(() => import('./v3/boms/BomApprovalsPage'));
const V3SalesOrdersPage = lazyPage(() => import('./v3/salesOrders/SalesOrdersPage'));
const V3SalesOrderPage = lazyPage(() => import('./v3/salesOrders/SalesOrderPage'));
const V3SalesOrderApprovalsPage = lazyPage(() => import('./v3/salesOrders/SalesOrderApprovalsPage'));
const V3PlanningOrdersPage = lazyPage(() => import('./v3/planning/PlanningOrdersPage'));
const V3OrderRequirementsPage = lazyPage(() => import('./v3/planning/OrderRequirementsPage'));
const V3PlanningSettingsPage = lazyPage(() => import('./v3/planning/PlanningSettingsPage'));
const V3MaterialPositionPage = lazyPage(() => import('./v3/planning/MaterialPositionPage'));
const V3ItemAllocationPage = lazyPage(() => import('./v3/planning/ItemAllocationPage'));
const V3BuyListPage = lazyPage(() => import('./v3/planning/BuyListPage'));
const V3ReadinessDashboardPage = lazyPage(() => import('./v3/planning/ReadinessDashboardPage'));
const V3MilestoneCalendarPage = lazyPage(() => import('./v3/planning/MilestoneCalendarPage'));
const V3SuppliersPage = lazyPage(() => import('./v3/purchasing/SuppliersPage'));
const V3PurchaseOrdersPage = lazyPage(() => import('./v3/purchasing/PurchaseOrdersPage'));
const V3NewPurchaseOrderPage = lazyPage(() => import('./v3/purchasing/NewPurchaseOrderPage'));
const V3ToOrderPage = lazyPage(() => import('./v3/purchasing/ToOrderPage'));
const V3PurchaseOrderPage = lazyPage(() => import('./v3/purchasing/PurchaseOrderPage'));
const V3PoTrailPage = lazyPage(() => import('./v3/purchasing/PoTrailPage'));
const V3DeliveriesPage = lazyPage(() => import('./v3/purchasing/DeliveriesPage'));
const V3ReceiveGoodsPage = lazyPage(() => import('./v3/purchasing/ReceiveGoodsPage'));
const V3DirectPurchasePage = lazyPage(() => import('./v3/purchasing/DirectPurchasePage'));
const V3GrnListPage = lazyPage(() => import('./v3/purchasing/GrnListPage'));
const V3GrnPage = lazyPage(() => import('./v3/purchasing/GrnPage'));
const V3ReturnNotesPage = lazyPage(() => import('./v3/purchasing/ReturnNotesPage'));
const V3NewReturnNotePage = lazyPage(() => import('./v3/purchasing/NewReturnNotePage'));
const V3ReturnNotePage = lazyPage(() => import('./v3/purchasing/ReturnNotePage'));
const V3InvoicesPage = lazyPage(() => import('./v3/purchasing/InvoicesPage'));
const V3NewInvoicePage = lazyPage(() => import('./v3/purchasing/NewInvoicePage'));
const V3InvoicePage = lazyPage(() => import('./v3/purchasing/InvoicePage'));
const V3DebitNotesPage = lazyPage(() => import('./v3/purchasing/DebitNotesPage'));
const V3NewDebitNotePage = lazyPage(() => import('./v3/purchasing/NewDebitNotePage'));
const V3DebitNotePage = lazyPage(() => import('./v3/purchasing/DebitNotePage'));
const V3PurchasingReportsPage = lazyPage(() => import('./v3/purchasing/PurchasingReportsPage'));
const V3MaterialIssueHomePage = lazyPage(() => import('./v3/issue/MaterialIssueHomePage'));
const V3IssueForOrderPage = lazyPage(() => import('./v3/issue/IssueForOrderPage'));
const V3MaterialIssueSlipPage = lazyPage(() => import('./v3/issue/MaterialIssueSlipPage'));
const V3ReceiveOrderPage = lazyPage(() => import('./v3/issue/ReceiveOrderPage'));
const V3CuttingHomePage = lazyPage(() => import('./v3/cutting/CuttingHomePage'));
const V3NewCutBatchPage = lazyPage(() => import('./v3/cutting/NewCutBatchPage'));
const V3CutBatchPage = lazyPage(() => import('./v3/cutting/CutBatchPage'));
const V3EndBitsPage = lazyPage(() => import('./v3/cutting/EndBitsPage'));
const V3OverCutsPage = lazyPage(() => import('./v3/cutting/OverCutsPage'));
const V3PocketingPage = lazyPage(() => import('./v3/cutting/PocketingPage'));   // pocketing / lining (20 Oct 2026)
const V3PlannerBoardPage = lazyPage(() => import('./v3/cutting/planner/PlannerBoardPage'));   // cutting planner (11 Dec 2026; the old cut plan page is gone)
const V3PlannerLinePage = lazyPage(() => import('./v3/cutting/planner/PlannerLinePage'));
const V3RollChecksPage = lazyPage(() => import('./v3/rollChecks/RollChecksPage'));   // roll check requests (11 Dec 2026, migration 122)
const V3RollCheckPage = lazyPage(() => import('./v3/rollChecks/RollCheckPage'));
const V3RollGroupsPage = lazyPage(() => import('./v3/cutting/RollGroupsPage'));   // roll grouping by shade / width (8 Nov 2026)
const V3FloorLayoutPage = lazyPage(() => import('./v3/production/FloorLayoutPage'));   // floor layout board (20 Oct 2026)
const V3FloorPage = lazyPage(() => import('./v3/floor/FloorPage'));                   // floor in-charge portal (19 Oct 2026, phase 4)
const V3ReworkStatusPage = lazyPage(() => import('./v3/floor/ReworkStatusPage'));
const V3SupervisorPage = lazyPage(() => import('./v3/floor/SupervisorPage'));
const V3ReconciliationsPage = lazyPage(() => import('./v3/reconciliations/ReconciliationsPage'));   // phase 6 (20 Oct 2026)
const V3ReconciliationPage = lazyPage(() => import('./v3/reconciliations/ReconciliationPage'));
const V3OrderTrimsPage = lazyPage(() => import('./v3/reconciliations/OrderTrimsPage'));   // trims by sales order (1 Dec 2026) — now sends to the order page
const V3OrderReconciliationPage = lazyPage(() => import('./v3/reconciliations/OrderReconciliationPage'));   // fabric + trims by sales order (2 Dec 2026)
const V3DepartmentLinesPage = lazyPage(() => import('./v3/masters/DepartmentLinesPage'));   // HR department → line (2 Dec 2026, migration 107)
const V3GstPage = lazyPage(() => import('./v3/masters/GstPage'));   // GST rates + items without GST (8 Dec 2026, migration 116)
const V3TrimRatesPage = lazyPage(() => import('./v3/masters/TrimRatesPage'));             // standard rates of trims (1 Dec 2026, migration 105)   // fabric end bits (19 Oct 2026, phase 3)
const V3MaterialReturnsPage = lazyPage(() => import('./v3/returns/MaterialReturnsPage'));   // return slips — cutting room back to the store (21 Oct 2026)
const V3MaterialReturnPage = lazyPage(() => import('./v3/returns/MaterialReturnPage'));
const V3ReplacementFabricPage = lazyPage(() => import('./v3/returns/ReplacementFabricPage'));   // fabric for material replacements (21 Oct 2026)
const V3StageCheckPage = lazyPage(() => import('./v3/production/StageCheckPage'));
const V3RecutsPage = lazyPage(() => import('./v3/production/RecutsPage'));
const V3LineLoadingPage = lazyPage(() => import('./v3/production/LineLoadingPage'));
const V3TrimShortagesPage = lazyPage(() => import('./v3/production/TrimShortagesPage'));
const V3TrimKitsPage = lazyPage(() => import('./v3/production/TrimKitsPage'));
const V3TrimKitPage = lazyPage(() => import('./v3/production/TrimKitPage'));
const V3TrimKitDetailPage = lazyPage(() => import('./v3/production/TrimKitDetailPage'));   // the loader's kit page (26 Nov 2026; was a redirect to the trim order)
const V3SamplesPage = lazyPage(() => import('./v3/samples/SamplesPage'));
// industrial engineering: Operation Bulletins, machine types (28 Nov 2026, migration 96)
const V3BulletinsPage = lazyPage(() => import('./v3/ie/BulletinsPage'));
const V3BulletinPage = lazyPage(() => import('./v3/ie/BulletinPage'));
const V3MachineTypesPage = lazyPage(() => import('./v3/ie/MachineTypesPage'));
// the day's line layout, operators & ID cards (28 Nov 2026, migration 97)
const V3LineLayoutPage = lazyPage(() => import('./v3/production/LineLayoutPage'));
const V3OperatorsPage = lazyPage(() => import('./v3/production/OperatorsPage'));
// operation claims: the scan station and the supervisor's review (28 Nov 2026, migration 98)
const V3ScanStationPage = lazyPage(() => import('./v3/production/ScanStationPage'));
const V3ClaimsPage = lazyPage(() => import('./v3/production/ClaimsPage'));
// efficiency (hourly board, operators, month) and lost time (30 Nov 2026, migration 99)
const V3EfficiencyPage = lazyPage(() => import('./v3/production/EfficiencyPage'));
const V3ProductionDashboardPage = lazyPage(() => import('./v3/production/ProductionDashboardPage'));   // production dashboard over the scan claims (13 Dec 2026)
const V3LostTimePage = lazyPage(() => import('./v3/production/LostTimePage'));
// HR: absentees, new joiners, exits (30 Nov 2026, migration 100)
const V3AbsenteesPage = lazyPage(() => import('./v3/hr/AbsenteesPage'));
const V3JoinersPage = lazyPage(() => import('./v3/hr/JoinersPage'));
const V3ExitsPage = lazyPage(() => import('./v3/hr/ExitsPage'));
// the HR portal moved from 2.0 (30 Nov 2026, migration 101)
const V3HrAttendancePage = lazyPage(() => import('./v3/hr/AttendancePage'));
const V3HrEmployeesPage = lazyPage(() => import('./v3/hr/EmployeesPage'));
const V3HrShiftsPage = lazyPage(() => import('./v3/hr/ShiftsPage'));
const V3HrImportsPage = lazyPage(() => import('./v3/hr/HrImportsPage'));
const V3SampleRequestPage = lazyPage(() => import('./v3/samples/SampleRequestPage'));
const V3UserAccessPage = lazyPage(() => import('./v3/access/UserAccessPage'));
const V3BomListPage = lazyPage(() => import('./v3/boms/BomListPage'));
const V3CustomersAdminPage = lazyPage(() => import('./v3/admin/CustomersPage'));
const V3SizesAdminPage = lazyPage(() => import('./v3/admin/SizesPage'));
const V3LinesAdminPage = lazyPage(() => import('./v3/admin/LinesPage'));
const V3WorkstationsAdminPage = lazyPage(() => import('./v3/admin/WorkstationsPage'));
const V3DefectCodesAdminPage = lazyPage(() => import('./v3/admin/DefectCodesPage'));
// the quality manager's portal (27 Dec 2026, migration 135)
const V3QualityHomePage = lazyPage(() => import('./v3/quality/QualityHomePage'));
const V3FinalAuditsPage = lazyPage(() => import('./v3/quality/FinalAuditsPage'));
const V3FinalAuditPage = lazyPage(() => import('./v3/quality/FinalAuditPage'));
const V3DefectOperationsPage = lazyPage(() => import('./v3/quality/DefectOperationsPage'));
const V3OperatorQualityPage = lazyPage(() => import('./v3/quality/OperatorQualityPage'));
const V3CompanyProfileAdminPage = lazyPage(() => import('./v3/admin/CompanyProfilePage'));
const V3SettingsPage = lazyPage(() => import('./v3/admin/SettingsPage'));
const V3UsersOnlinePage = lazyPage(() => import('./v3/admin/UsersOnlinePage'));
const V3OrderTrackerPage = lazyPage(() => import('./v3/tracker/OrderTrackerPage'));
const V3OrderTrackPage = lazyPage(() => import('./v3/tracker/OrderTrackPage'));
const V3InsightsPage = lazyPage(() => import('./v3/insights/InsightsPage'));
const V3OrderCostPage = lazyPage(() => import('./v3/insights/OrderCostPage'));
const V3PackingPage = lazyPage(() => import('./v3/packing/PackingPage'));
const V3ProblemsPage = lazyPage(() => import('./v3/problems/ProblemsPage'));
const V3ChatMentionsPage = lazyPage(() => import('./v3/chat/ChatMentionsPage'));   // tagged in order chats (15 Dec 2026)
const V3ProblemPage = lazyPage(() => import('./v3/problems/ProblemPage'));
const V3PackOrderPage = lazyPage(() => import('./v3/packing/PackOrderPage'));
const V3DispatchPage = lazyPage(() => import('./v3/packing/DispatchPage'));
const V3OrderClosePage = lazyPage(() => import('./v3/orders/OrderClosePage'));   // Ship & close (20 Oct 2026, phase 7)
const V3StoreItemsPage = lazyPage(() => import('./v3/store/StoreItemsPage'));
const V3TrimLocationsPage = lazyPage(() => import('./v3/store/TrimLocationsPage'));   // trim locations: search by location (27 Dec 2026, migration 134)
const V3TrimMovesPage = lazyPage(() => import('./v3/store/TrimMovesPage'));           // trim move list
const V3StoreItemPage = lazyPage(() => import('./v3/store/StoreItemPage'));
const V3StoreOpeningStockPage = lazyPage(() => import('./v3/store/StoreOpeningStockPage'));
const V3IssueSlipsPage = lazyPage(() => import('./v3/store/IssueSlipsPage'));
const V3NewIssueSlipPage = lazyPage(() => import('./v3/store/NewIssueSlipPage'));
const V3IssueSlipPage = lazyPage(() => import('./v3/store/IssueSlipPage'));
const V3ReorderPage = lazyPage(() => import('./v3/store/ReorderPage'));
const V3JobBoardPage = lazyPage(() => import('./v3/maintenance/JobBoardPage'));
const V3MaintenanceJobPage = lazyPage(() => import('./v3/maintenance/JobPage'));
const V3MachinesPage = lazyPage(() => import('./v3/maintenance/MachinesPage'));
const V3MachinePage = lazyPage(() => import('./v3/maintenance/MachinePage'));
const V3NeedleDeskPage = lazyPage(() => import('./v3/maintenance/NeedleDeskPage'));
const V3BrokenNeedlesPage = lazyPage(() => import('./v3/maintenance/BrokenNeedlesPage'));
const V3BrokenNeedlePage = lazyPage(() => import('./v3/maintenance/BrokenNeedlePage'));
const V3MaintenanceReportsPage = lazyPage(() => import('./v3/maintenance/MaintenanceReportsPage'));
const V3MachineDownPage = lazyPage(() => import('./v3/maintenance/MachineDownPage'));
const V3MyJobsPage = lazyPage(() => import('./v3/maintenance/MyJobsPage'));
const V3PmPage = lazyPage(() => import('./v3/maintenance/PmPage'));
const V3PmSchedulesPage = lazyPage(() => import('./v3/maintenance/PmSchedulesPage'));
const V3PmServicePage = lazyPage(() => import('./v3/maintenance/PmServicePage'));
const V3FloorMapPage = lazyPage(() => import('./v3/maintenance/FloorMapPage'));
const V3PlaceMachinesPage = lazyPage(() => import('./v3/maintenance/PlaceMachinesPage'));
const V3PurchaseRequisitionsPage = lazyPage(() => import('./v3/planning/PurchaseRequisitionsPage'));
const V3PurchaseRequisitionPage = lazyPage(() => import('./v3/planning/PurchaseRequisitionPage'));



// Route tree as a constant so lazyPage can read which pages belong to which
// portal (background download of a portal's other pages).
const appRoutes = (
    <Routes>
      {/* --- 1. PUBLIC ROUTES --- */}
      <Route path="/" element={<LoginPage />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/auth/callback" element={<AuthCallbackPage />} />
      <Route path="/unauthorized" element={<UnauthorizedPage />} />
      {/* No auth at all, by design — factory-floor TV/kiosk display, open link */}
      <Route path="/kiosk/workstation-scorecard" element={<PublicWorkstationScorecardPage />} />

      {/* --- 2. PROTECTED ROUTES --- */}
      <Route element={<ProtectedRoute />}>
        {/* The root path is the main entry point that redirects based on role */}
        <Route path="/init" element={<InitialRedirect />} />
        {/* 2.0 retired 28 Dec 2026: login goes straight to 3.0; the old chooser address too */}
        <Route path="/choose-version" element={<Navigate to="/v3" replace />} />
        {/* Version 3.0 */}
        <Route path="/v3" element={<V3Layout />}>
          <Route index element={<V3HomePage />} />
          <Route path="masters/garment-colours" element={<V3GarmentColoursPage />} />
          <Route path="masters/trim-settings" element={<V3TrimSettingsPage />} />
          <Route path="masters/trim-types" element={<V3TrimTypesPage />} />
          <Route path="masters/trim-items" element={<V3TrimItemsPage />} />
          <Route path="masters/opening-stock" element={<V3OpeningStockPage />} />
          <Route path="masters/fabric-items" element={<V3FabricItemsPage />} />
          <Route path="masters/fabric-stock" element={<V3FabricStockPage />} />
          <Route path="styles" element={<V3StylesPage />} />
          <Route path="styles/:id" element={<V3StyleDetailPage />} />
          <Route path="stage-types" element={<V3StageTypesPage />} />
          <Route path="boms" element={<V3BomListPage />} />
          <Route path="boms/:id" element={<V3BomPage />} />
          <Route path="boms/:id/trim-card" element={<V3TrimCardDesignerPage />} />
          <Route path="approvals" element={<V3ApprovalsPage />} />
          <Route path="orders/:id" element={<V3OrderRedirectPage />} />
          <Route path="bom-approvals" element={<V3BomApprovalsPage />} />
          <Route path="sales-orders" element={<V3SalesOrdersPage />} />
          <Route path="sales-orders/:id" element={<V3SalesOrderPage />} />
          <Route path="sales-order-approvals" element={<V3SalesOrderApprovalsPage />} />
          <Route path="planning" element={<V3PlanningOrdersPage />} />
          <Route path="planning/orders/:orderId" element={<V3OrderRequirementsPage />} />
          <Route path="planning/settings" element={<V3PlanningSettingsPage />} />
          <Route path="planning/position" element={<V3MaterialPositionPage />} />
          <Route path="planning/position/:kind/:itemId" element={<V3ItemAllocationPage />} />
          <Route path="planning/buy-list" element={<V3BuyListPage />} />
          <Route path="planning/readiness" element={<V3ReadinessDashboardPage />} />
          <Route path="planning/milestones" element={<V3MilestoneCalendarPage />} />
          <Route path="purchasing/suppliers" element={<V3SuppliersPage />} />
          <Route path="purchasing/to-order" element={<V3ToOrderPage />} />
          <Route path="purchasing/orders" element={<V3PurchaseOrdersPage />} />
          <Route path="purchasing/orders/new" element={<V3NewPurchaseOrderPage />} />
          <Route path="purchasing/orders/:id" element={<V3PurchaseOrderPage />} />
          <Route path="purchasing/orders/:id/trail" element={<V3PoTrailPage />} />
          <Route path="purchasing/deliveries" element={<V3DeliveriesPage />} />
          <Route path="purchasing/receive" element={<V3ReceiveGoodsPage />} />
          <Route path="purchasing/direct" element={<V3DirectPurchasePage />} />
          <Route path="purchasing/receive/:poId" element={<V3ReceiveGoodsPage />} />
          <Route path="purchasing/grns" element={<V3GrnListPage />} />
          <Route path="purchasing/grns/:id" element={<V3GrnPage />} />
          <Route path="purchasing/return-notes" element={<V3ReturnNotesPage />} />
          <Route path="purchasing/return-notes/new" element={<V3NewReturnNotePage />} />
          <Route path="purchasing/return-notes/:id" element={<V3ReturnNotePage />} />
          <Route path="purchasing/invoices" element={<V3InvoicesPage />} />
          <Route path="purchasing/invoices/new" element={<V3NewInvoicePage />} />
          <Route path="purchasing/invoices/:id" element={<V3InvoicePage />} />
          <Route path="purchasing/invoices/:id/edit" element={<V3NewInvoicePage />} />
          <Route path="purchasing/debit-notes" element={<V3DebitNotesPage />} />
          <Route path="purchasing/debit-notes/new" element={<V3NewDebitNotePage />} />
          <Route path="purchasing/debit-notes/:id" element={<V3DebitNotePage />} />
          <Route path="purchasing/reports" element={<V3PurchasingReportsPage />} />
          <Route path="material-issue" element={<V3MaterialIssueHomePage />} />
          <Route path="material-issue/orders/:orderId" element={<V3IssueForOrderPage />} />
          <Route path="material-issue/issues/:id" element={<V3MaterialIssueSlipPage />} />
          <Route path="material-issue/receive/:orderId" element={<V3ReceiveOrderPage />} />
          <Route path="cutting" element={<V3CuttingHomePage />} />
          <Route path="cutting/lines/:lineId/new" element={<V3NewCutBatchPage />} />
          <Route path="cutting/lines/:lineId/plan" element={<Navigate to="/v3/cutting/planner" replace />} />
          <Route path="cutting/planner" element={<V3PlannerBoardPage />} />
          <Route path="cutting/planner/lines/:lineId" element={<V3PlannerLinePage />} />
          <Route path="roll-checks" element={<V3RollChecksPage />} />
          <Route path="roll-checks/:id" element={<V3RollCheckPage />} />
          <Route path="cutting/orders/:orderId/roll-groups" element={<V3RollGroupsPage />} />
          <Route path="cutting/batches/:id" element={<V3CutBatchPage />} />
          <Route path="cutting/end-bits" element={<V3EndBitsPage />} />
          <Route path="cutting/over-cuts" element={<V3OverCutsPage />} />
          <Route path="cutting/pocketing" element={<V3PocketingPage />} />
          <Route path="floor" element={<V3FloorPage />} />
          <Route path="production/floor-layout" element={<V3FloorLayoutPage />} />
          <Route path="floor/rework" element={<V3ReworkStatusPage />} />
          <Route path="supervisor" element={<V3SupervisorPage />} />
          <Route path="reconciliations" element={<V3ReconciliationsPage />} />
          <Route path="reconciliations/order-trims" element={<V3OrderTrimsPage />} />
          <Route path="reconciliations/order" element={<V3OrderReconciliationPage />} />
          <Route path="reconciliations/:id" element={<V3ReconciliationPage />} />
          <Route path="masters/trim-rates" element={<V3TrimRatesPage />} />
          <Route path="masters/department-lines" element={<V3DepartmentLinesPage />} />
          <Route path="masters/gst" element={<V3GstPage />} />
          <Route path="material-returns" element={<V3MaterialReturnsPage />} />
          <Route path="material-returns/:id" element={<V3MaterialReturnPage />} />
          <Route path="replacement-fabric" element={<V3ReplacementFabricPage />} />
          <Route path="production/check" element={<V3StageCheckPage />} />
          <Route path="production/recuts" element={<V3RecutsPage />} />
          <Route path="production/loading" element={<V3LineLoadingPage />} />
          {/* Trim orders and kits (26 Nov 2026, migration 90): /v3/trim-kits?status=READY is the kits queue */}
          <Route path="trim-orders" element={<V3TrimKitsPage />} />
          <Route path="trim-orders/slips/:id" element={<V3MaterialIssueSlipPage />} />
          <Route path="trim-orders/:id" element={<V3TrimKitPage />} />
          <Route path="trim-shortages" element={<V3TrimShortagesPage />} />
          <Route path="trim-kits" element={<V3TrimKitsPage />} />
          <Route path="trim-kits/slips/:id" element={<V3MaterialIssueSlipPage />} />
          <Route path="trim-kits/:kitId" element={<V3TrimKitDetailPage />} />
          {/* Samples — fabric and trims for PP, size set … (26 Nov 2026, migration 91) */}
          <Route path="ie/bulletins" element={<V3BulletinsPage />} />
          <Route path="ie/bulletins/:id" element={<V3BulletinPage />} />
          <Route path="ie/machine-types" element={<V3MachineTypesPage />} />
          <Route path="production/line-layout" element={<V3LineLayoutPage />} />
          <Route path="production/operators" element={<V3OperatorsPage />} />
          <Route path="production/scan" element={<V3ScanStationPage />} />
          <Route path="production/claims" element={<V3ClaimsPage />} />
          <Route path="production/efficiency" element={<V3EfficiencyPage />} />
          <Route path="production/dashboard" element={<V3ProductionDashboardPage />} />
          <Route path="production/scorecard" element={<ScorecardDetailedPage />} />   {/* Detailed Scorecard inside 3.0 — top of the menu (22 Dec 2026) */}
          <Route path="hr/production" element={<V3ProductionDashboardPage />} />   {/* the same dashboard from People (HR), 13 Dec 2026 */}
          <Route path="production/lost-time" element={<V3LostTimePage />} />
          <Route path="hr/absentees" element={<V3AbsenteesPage />} />
          <Route path="hr/joiners" element={<V3JoinersPage />} />
          <Route path="hr/exits" element={<V3ExitsPage />} />
          <Route path="hr/attendance" element={<V3HrAttendancePage />} />
          <Route path="hr/employees" element={<V3HrEmployeesPage />} />
          <Route path="hr/shifts" element={<V3HrShiftsPage />} />
          <Route path="hr/imports" element={<V3HrImportsPage />} />
          <Route path="samples" element={<V3SamplesPage />} />
          <Route path="samples/:id" element={<V3SampleRequestPage />} />
          <Route path="admin/access" element={<V3UserAccessPage />} />
          <Route path="admin/customers" element={<V3CustomersAdminPage />} />
          <Route path="admin/sizes" element={<V3SizesAdminPage />} />
          <Route path="admin/lines" element={<V3LinesAdminPage />} />
          <Route path="admin/workstations" element={<V3WorkstationsAdminPage />} />
          <Route path="admin/defect-codes" element={<V3DefectCodesAdminPage />} />
          <Route path="quality" element={<V3QualityHomePage />} />
          <Route path="quality/audits" element={<V3FinalAuditsPage />} />
          <Route path="quality/audits/:id" element={<V3FinalAuditPage />} />
          <Route path="quality/defect-operations" element={<V3DefectOperationsPage />} />
          <Route path="quality/operators" element={<V3OperatorQualityPage />} />
          <Route path="admin/company-profile" element={<V3CompanyProfileAdminPage />} />
          <Route path="admin/settings" element={<V3SettingsPage />} />
          <Route path="admin/users-online" element={<V3UsersOnlinePage />} />
          <Route path="tracker" element={<V3OrderTrackerPage />} />
          <Route path="tracker/orders/:id" element={<V3OrderTrackPage />} />
          <Route path="insights" element={<V3InsightsPage />} />
          <Route path="insights/cost/:orderId" element={<V3OrderCostPage />} />
          <Route path="packing" element={<V3PackingPage />} />
          <Route path="problems" element={<V3ProblemsPage />} />
          <Route path="chat/mentions" element={<V3ChatMentionsPage />} />
          <Route path="problems/:id" element={<V3ProblemPage />} />
          <Route path="packing/orders/:orderId" element={<V3PackOrderPage />} />
          <Route path="packing/dispatches/:id" element={<V3DispatchPage />} />
          <Route path="orders/:orderId/close" element={<V3OrderClosePage />} />
          <Route path="maintenance" element={<V3JobBoardPage />} />
          <Route path="maintenance/jobs/:id" element={<V3MaintenanceJobPage />} />
          <Route path="maintenance/machines" element={<V3MachinesPage />} />
          <Route path="maintenance/machines/:id" element={<V3MachinePage />} />
          <Route path="maintenance/needles" element={<V3NeedleDeskPage />} />
          <Route path="maintenance/broken-needles" element={<V3BrokenNeedlesPage />} />
          <Route path="maintenance/broken-needles/:id" element={<V3BrokenNeedlePage />} />
          <Route path="maintenance/reports" element={<V3MaintenanceReportsPage />} />
          <Route path="maintenance/report" element={<V3MachineDownPage />} />
          <Route path="maintenance/my-jobs" element={<V3MyJobsPage />} />
          <Route path="maintenance/pm" element={<V3PmPage />} />
          <Route path="maintenance/pm/services/:id" element={<V3PmServicePage />} />
          <Route path="maintenance/pm-schedules" element={<V3PmSchedulesPage />} />
          <Route path="maintenance/floor" element={<V3FloorMapPage />} />
          <Route path="maintenance/floor/place" element={<V3PlaceMachinesPage />} />
          <Route path="store/trim-locations" element={<V3TrimLocationsPage />} />
          <Route path="store/trim-moves" element={<V3TrimMovesPage />} />
          <Route path="store/items" element={<V3StoreItemsPage />} />
          <Route path="store/items/:id" element={<V3StoreItemPage />} />
          <Route path="store/opening-stock" element={<V3StoreOpeningStockPage />} />
          <Route path="store/issues" element={<V3IssueSlipsPage />} />
          <Route path="store/issues/new" element={<V3NewIssueSlipPage />} />
          <Route path="store/issues/:id" element={<V3IssueSlipPage />} />
          <Route path="store/reorder" element={<V3ReorderPage />} />
          <Route path="store/requisitions" element={<V3PurchaseRequisitionsPage purpose="STORE" />} />
          <Route path="store/requisitions/:id" element={<V3PurchaseRequisitionPage />} />
          <Route path="planning/purchase-requisitions" element={<V3PurchaseRequisitionsPage />} />
          <Route path="planning/purchase-requisitions/:id" element={<V3PurchaseRequisitionPage />} />
        </Route>
        <Route path="/sewing-machine-complaints" element={<SewingMachineComplaintPage />} />
        {/* Bug Reporting — any logged-in user can file/view their own reports */}
        <Route path="/bug-reports" element={<MyBugReportsPage />} />
        <Route path="/bug-reports/:id" element={<BugReportDetailPage />} />
        {/* Notification link_to aliases — backend paths mapped onto real portal routes */}
        <Route path="/store/trim-orders/:orderId" element={<RedirectWithParams to="/store-manager/trim-orders" />} />
        <Route path="/trim-kits/orders/:orderId" element={<TrimKitLinkResolver />} />
        
        {/* Admin Portal */}
        <Route path="/admin" element={<AdminProtectedRoute><AdminLayout /></AdminProtectedRoute>}>
          <Route index element={<Navigate to="dashboard" replace />} />
          <Route path="dashboard" element={<ScorecardDetailedPage />} />
          <Route path="users" element={<UserManagementPage />} />
          <Route path="suppliers" element={<SupplierManagementPage />} />
          <Route path="customers" element={<CustomerManagementPage />} />
          <Route path="sizes" element={<SizesPage />} />
          <Route path="inventory" element={<TrimsDashboardPage />} />
          <Route path="trim-items" element={<TrimItemsPage />} />
          <Route path="trim-item-variants" element={<TrimItemVariantsPage />} />
          <Route path="production-lines" element={<ProductionLinesPage />} />
          <Route path="production-line-types" element={<ProductionLineTypesPage />} />
          <Route path="scorecard-detailed" element={<ScorecardDetailedPage />} />
          <Route path="fabric-colors" element={<FabricColorsPage />} />
          <Route path="fabric-types" element={<FabricTypesPage />} />
          <Route path ="asset-management" element={<AssetManagementPage />} />  
          <Route path="sewing-machine-complaints" element={<SewingMachineComplaintPage />} />
          <Route path="line-config" element={<AdminLineConfigPage />} />
          <Route path="label-printers" element={<LabelPrinterSetupPage />} />
          <Route path="label-queue" element={<LabelPrintQueuePage />} />  

          
         
          <Route path="workstation-management" element={<WorkstationManagement />} />
          
          <Route path="portal-management" element={<PortalManagementPage />} />
          <Route path="trim-management" element={<TrimManagementPage />} />
          <Route path="maintenance-dashboard" element={<AdminMaintenanceDashboard />} />
          <Route path="maintenance-schedule" element={<MaintenanceSchedulePage />} />
          <Route path="company-profile" element={<CompanyProfilePage />} />
          <Route path="trim-clusters" element={<TrimClustersPage />} />
          <Route path="spares-analytics" element={<SparesAnalyticsPage />} />
          <Route path="spares" element={<SparePartsPage />} />
          <Route path="general-items" element={<GeneralItemsMasterPage />} />
          <Route path="bug-reports" element={<BugReportAdminDashboardPage />} />
          <Route path="bug-reports/:id" element={<BugReportDetailPage />} />
      </Route>

              {/* Store Manager Portal */}
        <Route path="/store-manager" element={<StoreManagerProtectedRoute><StoreManagerLayout /></StoreManagerProtectedRoute>}>
          {/* Fabric moved to its own portal — /fabric-store-portal (role: fabric_store_manager) */}
          <Route index element={<Navigate to="trim-management" replace />} />
          <Route path="trim-management" element={<TrimManagementPage />} />

          {/* Corrected Routes for Trim Orders */}
          {/* This route displays the list of all orders */}
          <Route path="trim-orders" element={<TrimOrdersPage />} />
          
          {/* This route displays the details of a single, specific order */}
          <Route path="trim-orders/:orderId" element={<TrimOrderDetailPage />} />
          
          <Route path="trim-orders/:orderId/summary" element={<TrimOrderSummaryPage />} />
          <Route path="trim-kits/history" element={<KitHistoryPage />} />
          <Route path="trim-reservations" element={<TrimReservationsPage />} />
          <Route path="supplier-color-codes" element={<SupplierColorCodesPage />} />
          <Route path="trim-stock-ledger" element={<TrimStockLedgerPage />} />

          <Route path="spare-parts" element={<SparePartsPage />} />
          <Route path="spare-parts-issuance" element={<SparesIssuanceDashboard />} />
          <Route path="spares-analytics" element={<SparesAnalyticsPage />} />
          <Route path="orders" element={<OrdersPage />} />
          <Route path="orders/:id" element={<PurchaseFlowPage />} />
          <Route path="inwards" element={<InwardsPage />} />
          <Route path="raise-requirement" element={<RaiseRequirementPage />} />
          <Route path="general-items" element={<GeneralItemsPage />} />
          <Route path="planning" element={<MerchandiserPlanningPage />} />
          <Route path="production-workflow" element={<ProductionWorkflowDashboard />} />
        </Route>

        {/* Production Manager Portal */}
        <Route path="/production-manager" element={<ProductionManagerProtectedRoute><ProductionManagerLayout /></ProductionManagerProtectedRoute>}>
          <Route index element={<ProductionWorkflowDashboard />} />
          <Route path="dashboard" element={<ProductionWorkflowDashboard />} />
          <Route path="production-lines" element={<ProductionLinesPage />} />
          <Route path="factory-layout-planner" element={<FactoryLayoutPlannerPage />} />
          <Route path="production-line-types" element={<ProductionLineTypesPage />} />
          <Route path="workstation-management" element={<WorkstationManagement />} />
          <Route path="batches/new" element={<CreateProductionBatchForm />} />
          <Route path="batches/edit/:batchId" element={<CreateProductionBatchForm />} />
          <Route path="sewing-machine-complaints" element={<SewingMachineComplaintPage />} />
          <Route path="production-workflow" element={<ProductionWorkflowDashboard />} />
          <Route path="batch-cutting-details/:batchId" element={<BatchCuttingDetailsPage />} />
          <Route path ="asset-management" element={<AssetManagementPage />} />  
          <Route path="maintenance-dashboard" element={<AdminMaintenanceDashboard />} />
          <Route path="maintenance-schedule" element={<MaintenanceSchedulePage />} />
          {/* <Route path="maintenance-logs" element={<MaintenanceLogsPage />} /> */}

          <Route path="batch-details/:batchId" element={<BatchCuttingDetailsPage />} />
          <Route path="batch-cutting-details/:batchId" element={<BatchCuttingDetailsPage />} />
          <Route path="capacity-dashboard" element={<ProductionCapacityDashboard />} />
          <Route path="reports/daily-costing" element={<ProductionCostingDashboard />} />
          <Route path="settings" element={<ProductionSettingsPage />} />
          <Route path="reports/production-analytics" element={<ProductionAnalyticsDashboard />} />
          <Route path="defect-code-line-types" element={<DefectCodeLineTypePage />} />
          <Route path="qc-analytics" element={<QCAnalyticsDashboard />} />
          <Route path="production-targets" element={<ProductionTargetPage />} />
          <Route path="scorecard" element={<ScoreboardPage />} />
          <Route path="scorecard-detailed" element={<ScorecardDetailedPage />} />
          <Route path="bom-approvals" element={<BomApprovalPage />} />
          <Route path="job-work" element={<JobWorkDashboardPage />} />
          <Route path="planning" element={<MerchandiserPlanningPage />} />
          <Route path="trim-kits/orders/:orderId" element={<KitOrderPage />} />
          <Route path="trim-kits/history" element={<KitHistoryPage />} />
          <Route path="bug-reports" element={<BugReportAdminDashboardPage />} />
          <Route path="bug-reports/:id" element={<BugReportDetailPage />} />

        </Route>
      </Route>


      <Route path="/accounts" element={<SalesAccessProtectedRoute><AccountsLayout /></SalesAccessProtectedRoute>}>
            {/* Redirect /accounts to the orders list */}
            <Route index element={<Navigate to="sales/orders" />} />
            <Route path="production-workflow" element={<ProductionWorkflowDashboard />} />
            {/* Sales Order Routes */}
            <Route path="sales/new" element={<CreateSalesOrder />} />
            <Route path="sales/:orderId/edit" element={<CreateSalesOrder />} />
            <Route path="sales/orders" element={<SalesOrderListPage />} />
            <Route path="fabric-rolls" element={<FabricRollManagementPage />} />
            {/* Purchase Department pages rendered inside AccountsLayout */}
            <Route path="purchase/orders" element={<OrdersPage />} />
            <Route path="purchase/orders/:id" element={<PurchaseFlowPage />} />
            <Route path="purchase/invoices" element={<PurchaseInvoicesPage />} />
            <Route path="purchase/trims-ledger" element={<TrimsLedgerPage />} />
            <Route path="purchase/supplier-color-codes" element={<SupplierColorCodesPage />} />
            <Route path="purchase/inwards" element={<InwardsPage />} />
            <Route path="job-work" element={<AccountsJobWorkPage />} />
            {/* Asset Management accessible to accountants */}
            <Route path="asset-management" element={<AssetManagementPage />} />
        </Route>

      <Route path="/cutting-portal" element={<CuttingOperatorProtectedRoute><CuttingPortalLayout /></CuttingOperatorProtectedRoute>}>
          <Route index element={<CuttingDashboardPage />} />
          <Route path="dashboard" element={<CuttingDashboardPage />} />
          <Route path="batch-details/:batchId" element={<BatchCuttingDetailsPage />} />
          <Route path="sewing-machine-complaints" element={<SewingMachineComplaintPage />} />
          <Route path="labels" element={<LabelPrintQueuePage />} />

          {/* Add this new route */}
          {/* <Route path="cut/:batchId/:rollId" element={<CuttingFormPage />} /> */}
          {/* ... other cutting portal routes ... */}
      </Route>
      

      {/* Line Loader Portal */}
      <Route path="/line-loader" element={<LineLoaderProtectedRoute><LineLoaderLayout /></LineLoaderProtectedRoute>}>
          <Route index element={<LineLoaderDashboardPage />} />
          <Route path="dashboard" element={<LineLoaderDashboardPage />} />
          <Route path="trim-kits" element={<KitPickupQueuePage />} />
          <Route path="trim-kits/history" element={<KitHistoryPage />} />
          <Route path="trim-kits/orders/:orderId" element={<KitOrderPage />} />
          <Route path="trim-orders/:orderId/summary" element={<TrimOrderSummaryPage />} />
          <Route path="sewing-machine-complaints" element={<SewingMachineComplaintPage />} />


          {/* Add more line loader specific routes here later */}
      </Route>    


      <Route path="/validation-portal" element={<ValidationUserProtectedRoute><ValidationPortalLayout /></ValidationUserProtectedRoute>}>
          <Route index element={<ValidationDashboardPage />} />
          <Route path="dashboard" element={<ValidationDashboardPage />} />
      </Route>

      <Route path="/checking-portal" element={<CheckingUserProtectedRoute><CheckingPortalLayout /></CheckingUserProtectedRoute>}>
          <Route index element={<CheckingWorkstationDashboardPage />} />
          <Route path="dashboard" element={<CheckingWorkstationDashboardPage />} />
          <Route path="batch-details/:batchId" element={<BatchCuttingDetailsPage />} />
      </Route>

      <Route path="/universal-checker" >
          <Route index element={<UniversalWorkstationDashboard />} />
          <Route path="dashboard" element={<UniversalWorkstationDashboard />} />
          

      </Route>


      <Route path="/initialization-portal" element={<InitializationPortalProtectedRoute><InitializationPortalLayout /></InitializationPortalProtectedRoute>}>
          <Route index element={<InitializationDashboardPortalPage />} />
          <Route path="dashboard" element={<InitializationDashboardPortalPage />} />
          <Route path="alter-pieces" element={<AlterPiecesDashboardPage />} />
          <Route path="material-replacements" element={<MaterialReplacementsPage />} />
          <Route path="ready-to-load" element={<ReadyToLoadPage />} />

          <Route path="summary" element={<NumberingBatchDetailsPage />} />
          <Route path="sewing-machine-complaints" element={<SewingMachineComplaintPage />} />
          <Route path="reports" element={<CuttingManagerReportPage />} />
          <Route path="batch-details/:batchId" element={<BatchCuttingDetailsPage />} />
          <Route path="batch-cutting-details/:batchId" element={<BatchCuttingDetailsPage />} />
          <Route path="production-workflow" element={<ProductionWorkflowDashboard />} />
          <Route path="batches/new" element={<CreateProductionBatchForm />} />
          <Route path="batches/edit/:batchId" element={<CreateProductionBatchForm />} />
          <Route path="reports/daily" element={<CuttingDailyReportPage />} />
          <Route path="management/interlining-rules" element={<InterliningManagerPage />} />
          <Route path="maintenance/sewing-machine-complaints" element={<SewingMachineComplaintPage />} />
          <Route path="line-staff" element={<LineStaffCostingPage />} />
          <Route path="production-logs" element={<OutputLogsPage />} />
          <Route path="fabric-rolls" element={<FabricRollManagementPage />} />
          <Route path="scorecard" element={<ScoreboardPage />} />
      </Route>

      <Route path="/preparation-unload-portal" element={<PreparationUnloadProtectedRoute><PreparationUnloadLayout /></PreparationUnloadProtectedRoute>}>
          <Route index element={<PreparationUnloadDashboardPage />} />
          <Route path="dashboard" element={<PreparationUnloadDashboardPage />} />
          <Route path="sewing-machine-complaints" element={<SewingMachineComplaintPage />} />

          {/* Add more preparation portal specific routes here later */}
      </Route>

      <Route path="/preparation-manager" element={<PreparationManagerProtectedRoute><PreparationManagerLayout /></PreparationManagerProtectedRoute>}>
          <Route index element={<PreparationManagerDashboardPage />} />
          <Route path="dashboard" element={<PreparationManagerDashboardPage />} />
          <Route path="sewing-machine-complaints" element={<SewingMachineComplaintPage />} />
          

          {/* Add more preparation manager specific routes here later */}
      </Route>

      <Route path="/sewing-part-operator" element={<SewingPartProtectedRoute><SewingPartLayout /></SewingPartProtectedRoute>}>
          <Route index element={<SewingPartDashboardPage />} />
          <Route path="dashboard" element={<SewingPartDashboardPage />} />
          {/* Add more sewing part operator specific routes here later */}
      </Route>

      <Route path="/sewing-manager" element={<SewingManagerProtectedRoute><SewingManagerLayout /></SewingManagerProtectedRoute>}>
          <Route index element={<SewingManagerDashboardPage />} />
          <Route path="dashboard" element={<SewingManagerDashboardPage />} />
          <Route path="sewing-machine-complaints" element={<SewingMachineComplaintPage />} />
          <Route path="maintenance/sewing-machine-complaints" element={<SewingMachineComplaintPage />} />
          <Route path="line-staff" element={<LineStaffCostingPage />} />
          <Route path="production-logs" element={<OutputLogsPage />} />
          <Route path="override-password" element={<OverridePasswordPage />} />
          {/* Add more sewing manager specific routes here later */}
      </Route>  

      <Route path="/garment-checker" element={<GarmentLayout />}>
          <Route index element={<GarmentProcessingPortal />} />
          <Route path="dashboard" element={<GarmentProcessingPortal />} />
          <Route path="monitor" element={<GarmentMonitor />} />
          {/* Add more assembly operator specific routes here later */}
      </Route>  


    {/* mechanics portal */}
    <Route path="/mechanics-portal" element={<MechanicsProtectedRoute><MechanicsLayout /></MechanicsProtectedRoute>}>
        <Route index element={<MechanicsDashboardPage />} />
        <Route path="dashboard" element={<MechanicsDashboardPage />} />
        {/* Add more mechanics operator specific routes here later */}
    </Route>

    <Route path="/dispatch-portal" element={<DispatchProtectedRoute><DispatchLayout /></DispatchProtectedRoute>}>
        <Route index element={<DispatchDashboardPage />} />
        <Route path="dashboard" element={<DispatchDashboardPage />} />
        <Route path="receipts" element={<DispatchReceiptsPage />} />
        <Route path="job-work" element={<DispatchJobWorkPage />} />
        <Route path="production-workflow" element={<ProductionWorkflowDashboard />} />
        <Route path="scorecard" element={<ScoreboardPage />} />
        <Route path="scorecard-detailed" element={<ScorecardDetailedPage />} />
        <Route path="attendance" element={<HrPortalMovedPage embedded />} />
    </Route>

    <Route path="/fabric-store-portal" element={<FabricStoreProtectedRoute><FabricStoreLayout /></FabricStoreProtectedRoute>}>
        <Route index element={<Navigate to="rolls" replace />} />
        <Route path="dashboard" element={<Navigate to="/fabric-store-portal/rolls" replace />} />
        <Route path="rolls" element={<FabricRollsPage />} />
        <Route path="inwards" element={<FabricInwardsPage />} />
        <Route path="planning" element={<MerchandiserPlanningPage />} />
    </Route>


    {/* 2.0 HR portal taken down 1 Dec 2026 — any /hr-portal address shows the move to 3.0 → People */}
    <Route path="/hr-portal/*" element={<HRProtectedRoute><HrPortalMovedPage /></HRProtectedRoute>} />

    <Route path="/maintenance/sewing-machine-complaints" element={<SewingMachineComplaintPage />} />

    {/* Merchandiser Portal */}
    <Route path="/merchandiser" element={<MerchandiserProtectedRoute><MerchandiserLayout /></MerchandiserProtectedRoute>}>
        <Route index element={<Navigate to="bom" replace />} />
        <Route path="bom" element={<BomDashboardPage />} />
        <Route path="bom/new" element={<BomFormPage />} />
        <Route path="bom/:bomId/edit" element={<BomFormPage />} />
        <Route path="bom/:bomId/measurement-chart" element={<GarmentMeasurementChartPage />} />
        <Route path="planning" element={<MerchandiserPlanningPage />} />
        <Route path="release-recommendations" element={<ReleaseRecommendationsPage />} />
        <Route path="production-workflow" element={<ProductionWorkflowDashboard />} />
        <Route path="sales-orders" element={<SalesOrderListPage />} />
        <Route path="fabric-rolls" element={<FabricRollManagementPage />} />
        <Route path="products" element={<ProductManagementPage />} />
        <Route path="product-brands" element={<ProductBrandsPage />} />
        <Route path="product-types" element={<ProductTypesPage />} />
        <Route path="product-piece-parts" element={<PiecePartsPage />} />
    </Route>

    {/* Purchase Department Portal */}
    <Route path="/purchase-department" element={<PurchaseDepartmentProtectedRoute><PurchaseDepartmentLayout /></PurchaseDepartmentProtectedRoute>}>
        <Route index element={<Navigate to="orders" replace />} />
        {/* Requirements is off the portal nav (see PurchaseDepartmentLayout's NAV
            comment) but the route stays — TrimLossLayout's purchase_manager
            dashboard link and ReplacementPanel's standalone review link both
            still point here. */}
        <Route path="requirements" element={<RequirementsPage />} />
        <Route path="raise-requirement" element={<RaiseRequirementPage />} />
        <Route path="orders" element={<OrdersPage />} />
        <Route path="orders/:id" element={<PurchaseFlowPage />} />
        <Route path="fabric-rolls" element={<FabricRollManagementPage />} />
        <Route path="suppliers" element={<SupplierManagementPage />} />
        <Route path="supplier-color-codes" element={<SupplierColorCodesPage />} />
        <Route path="inwards" element={<InwardsPage />} />
        <Route path="grn-invoices-by-date" element={<GrnInvoiceByDatePage />} />
    </Route>

    {/* Receiver Portal */}
    <Route path="/receiver" element={<ReceiverProtectedRoute><ReceiverLayout /></ReceiverProtectedRoute>}>
        <Route index element={<Navigate to="dashboard" replace />} />
        <Route path="dashboard" element={<ReceiverDashboardPage />} />
    </Route>

    {/* Trim Loss (lost trim) exception — top-level group; satisfies the hardcoded
        /trim-loss/... links in KitHistoryPage and all trim-loss notification link_to targets. */}
    <Route path="/trim-loss" element={<TrimLossProtectedRoute><TrimLossLayout /></TrimLossProtectedRoute>}>
        <Route index element={<TrimLossRegisterPage />} />
        <Route path="cases/:id" element={<CaseDetailPage />} />
        <Route path="near-misses" element={<TrimLossRegisterPage nearMiss />} />
        <Route path="recovery" element={<HrRecoveryQueuePage />} />
    </Route>

    {/* QA Portal — QC analytics dashboard + Final QC (pre-dispatch AQL check).
        Top-level group so it's reachable by every role the spec allows, not
        nested under any single existing portal. */}
    <Route path="/qa-portal" element={<QaPortalProtectedRoute><QaPortalLayout /></QaPortalProtectedRoute>}>
        <Route index element={<LiveQcTrackingPage />} />
        <Route path="analytics" element={<QCAnalyticsDashboard />} />
        <Route path="defect-code-line-types" element={<DefectCodeLineTypePage />} />
        <Route path="production-workflow" element={<ProductionWorkflowDashboard />} />
        <Route path="final-qc" element={<FinalQcRegisterPage />} />
        <Route path="final-qc/:id" element={<FinalQcDetailPage />} />
    </Route>

      {/* --- 3. CATCH-ALL REDIRECT --- */}
      <Route path="*" element={<Navigate to="/" />} />
    </Routes>
);
registerPrefetchGroups(appRoutes);

function App() {
  return (
    <>
      <OfflineBanner />
      <RetiredV2Guard>{appRoutes}</RetiredV2Guard>
    </>
  );
}

export default App;

