import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarDays,
  CheckCircle2,
  FileText,
  History,
  Lock,
  Plus,
  Printer,
  ShieldAlert,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { useSalesPro } from '../context/SalesProContext';
import {
  HR_EVENT_TYPE_LABELS,
  type Employee,
  type EmployeeContractType,
  type EmployeeStatus,
  type HrEventType,
  type PayrollEntry,
} from '../types/erp2';
import { formatBRL, formatDateBR, formatDateTimeBR } from '../utils/salesEngine';
import { CompanyDocumentFooter, CompanyDocumentHeader } from './CompanyBrandElements';

const CONTRACT_LABELS: Record<EmployeeContractType, string> = {
  clt: 'CLT',
  pj: 'PJ',
  estagio: 'Estágio',
  temporario: 'Temporário',
  socio_pro_labore: 'Sócio / Pró-labore',
};

const STATUS_LABELS: Record<EmployeeStatus, { label: string; cls: string }> = {
  active: { label: 'Ativo', cls: 'bg-emerald-50 text-emerald-700' },
  vacation: { label: 'Férias', cls: 'bg-blue-50 text-blue-700' },
  leave: { label: 'Afastado', cls: 'bg-amber-50 text-amber-800' },
  terminated: { label: 'Desligado', cls: 'bg-slate-200 text-slate-700' },
};

function maskSensitive(value: string | undefined, canView: boolean): string {
  if (!canView) return '••• Protegido';
  return value || '—';
}

export const HrPayrollView: React.FC = () => {
  const {
    data,
    activeCompanyId,
    currentRolePermission,
    saveEmployee,
    saveHrEvent,
    generatePayrollRun,
    updatePayrollRunStatus,
  } = useSalesPro();

  const canViewSensitive = Boolean(currentRolePermission.canViewHrSensitive);
  const canManagePayroll = Boolean(currentRolePermission.canManagePayroll);

  const [tab, setTab] = useState<'employees' | 'events' | 'payroll'>('employees');
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Employee modal
  const [empModalOpen, setEmpModalOpen] = useState(false);
  const [historyEmp, setHistoryEmp] = useState<Employee | null>(null);
  const [editEmpId, setEditEmpId] = useState<string | undefined>();
  const [fullName, setFullName] = useState('');
  const [cpf, setCpf] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [roleTitle, setRoleTitle] = useState('');
  const [department, setDepartment] = useState('');
  const [baseSalary, setBaseSalary] = useState(3000);
  const [dependentsCount, setDependentsCount] = useState(0);
  const [admissionDate, setAdmissionDate] = useState(new Date().toISOString().slice(0, 10));
  const [contractType, setContractType] = useState<EmployeeContractType>('clt');
  const [workSchedule, setWorkSchedule] = useState('Seg-Sex · 44h semanais');
  const [bankName, setBankName] = useState('');
  const [bankAgency, setBankAgency] = useState('');
  const [bankAccount, setBankAccount] = useState('');
  const [pixKey, setPixKey] = useState('');
  const [empStatus, setEmpStatus] = useState<EmployeeStatus>('active');
  const [historyNote, setHistoryNote] = useState('');

  // HR Event modal
  const [eventModalOpen, setEventModalOpen] = useState(false);
  const [evEmployeeId, setEvEmployeeId] = useState('');
  const [evType, setEvType] = useState<HrEventType>('overtime');
  const [evMonth, setEvMonth] = useState(new Date().toISOString().slice(0, 7));
  const [evDate, setEvDate] = useState(new Date().toISOString().slice(0, 10));
  const [evAmount, setEvAmount] = useState(0);
  const [evDesc, setEvDesc] = useState('');

  // Payroll state
  const [payrollMonth, setPayrollMonth] = useState(new Date().toISOString().slice(0, 7));
  const [disclaimerChecked, setDisclaimerChecked] = useState(false);
  const [payslipEntry, setPayslipEntry] = useState<PayrollEntry | null>(null);

  const employees = useMemo(
    () => data.employees.filter((e) => e.companyId === activeCompanyId),
    [data.employees, activeCompanyId],
  );

  const hrEvents = useMemo(
    () =>
      data.hrEvents
        .filter((e) => e.companyId === activeCompanyId)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [data.hrEvents, activeCompanyId],
  );

  const activeRun = useMemo(
    () => data.payrollRuns.find((r) => r.companyId === activeCompanyId && r.referenceMonth === payrollMonth),
    [data.payrollRuns, activeCompanyId, payrollMonth],
  );

  const companyAccounts = useMemo(
    () => data.bankAccounts.filter((a) => a.status === 'active' && (a.companyId === activeCompanyId || !a.companyId)),
    [data.bankAccounts, activeCompanyId],
  );

  const openEmpModal = (emp?: Employee) => {
    setEditEmpId(emp?.id);
    setFullName(emp?.fullName ?? '');
    setCpf(emp?.cpf ?? '');
    setEmail(emp?.email ?? '');
    setPhone(emp?.phone ?? '');
    setRoleTitle(emp?.roleTitle ?? '');
    setDepartment(emp?.department ?? '');
    setBaseSalary(emp?.baseSalary ?? 3000);
    setDependentsCount(emp?.dependentsCount ?? 0);
    setAdmissionDate(emp?.admissionDate ?? new Date().toISOString().slice(0, 10));
    setContractType(emp?.contractType ?? 'clt');
    setWorkSchedule(emp?.workSchedule ?? 'Seg-Sex · 44h semanais');
    setBankName(emp?.bankName ?? '');
    setBankAgency(emp?.bankAgency ?? '');
    setBankAccount(emp?.bankAccount ?? '');
    setPixKey(emp?.pixKey ?? '');
    setEmpStatus(emp?.status ?? 'active');
    setHistoryNote('');
    setEmpModalOpen(true);
  };

  const handleSaveEmployee = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim() || !cpf.trim()) return;
    await saveEmployee(
      {
        id: editEmpId,
        fullName: fullName.trim(),
        cpf: cpf.trim(),
        email: email.trim(),
        phone: phone.trim() || undefined,
        roleTitle: roleTitle.trim() || 'Colaborador',
        department: department.trim() || 'Geral',
        baseSalary,
        dependentsCount,
        admissionDate,
        contractType,
        workSchedule: workSchedule.trim(),
        bankName: bankName.trim() || undefined,
        bankAgency: bankAgency.trim() || undefined,
        bankAccount: bankAccount.trim() || undefined,
        pixKey: pixKey.trim() || undefined,
        status: empStatus,
      },
      historyNote,
    );
    setEmpModalOpen(false);
    setFeedback({ type: 'ok', text: editEmpId ? 'Dados do colaborador atualizados.' : 'Colaborador cadastrado com sucesso.' });
  };

  const handleSaveEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    const emp = employees.find((x) => x.id === evEmployeeId) ?? employees[0];
    if (!emp) return;
    await saveHrEvent({
      employeeId: emp.id,
      employeeName: emp.fullName,
      type: evType,
      referenceMonth: evMonth,
      startDate: evDate,
      amount: evAmount,
      description: evDesc.trim() || HR_EVENT_TYPE_LABELS[evType],
      status: 'approved',
    });
    setEventModalOpen(false);
    setEvDesc('');
    setEvAmount(0);
    setFeedback({ type: 'ok', text: `Evento "${HR_EVENT_TYPE_LABELS[evType]}" registrado para ${emp.fullName}.` });
  };

  const handlePayrollAction = async (nextStatus: 'reviewed' | 'approved' | 'closed') => {
    if (!activeRun) return;
    const res = await updatePayrollRunStatus(
      activeRun.id,
      nextStatus,
      disclaimerChecked || activeRun.disclaimerAccepted,
      companyAccounts[0]?.id,
    );
    setFeedback(
      res.ok
        ? {
            type: 'ok',
            text:
              nextStatus === 'closed'
                ? `Folha ${activeRun.referenceMonth} fechada! Conta a pagar gerada automaticamente no Financeiro.`
                : `Folha ${activeRun.referenceMonth} atualizada para "${nextStatus}".`,
          }
        : { type: 'err', text: res.error || 'Erro ao atualizar status da folha.' },
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Recursos Humanos & Folha de Pagamento</h1>
          <p className="text-sm text-slate-500">
            Cadastro completo de funcionários, controle de ocorrências e prévia mensal de folha com proteção de dados pessoais (LGPD/RBAC).
          </p>
        </div>
        <div className="inline-flex rounded-lg border border-slate-200 bg-white p-1">
          <button
            type="button"
            onClick={() => setTab('employees')}
            className={`px-3 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1.5 ${
              tab === 'employees' ? 'bg-navy-950 text-white' : 'text-slate-600'
            }`}
          >
            <Users className="w-3.5 h-3.5" /> Funcionários ({employees.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('events')}
            className={`px-3 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1.5 ${
              tab === 'events' ? 'bg-navy-950 text-white' : 'text-slate-600'
            }`}
          >
            <CalendarDays className="w-3.5 h-3.5" /> Ocorrências ({hrEvents.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('payroll')}
            className={`px-3 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1.5 ${
              tab === 'payroll' ? 'bg-navy-950 text-white' : 'text-slate-600'
            }`}
          >
            <Wallet className="w-3.5 h-3.5" /> Folha Mensal
          </button>
        </div>
      </div>

      {!canViewSensitive && (
        <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-center gap-2.5">
          <Lock className="w-4 h-4 shrink-0" />
          <span>
            Seu perfil não possui permissão de acesso a <strong>dados sensíveis de RH</strong>. CPF, salários, dados bancários e chaves Pix permanecem mascarados.
          </span>
        </div>
      )}

      {feedback && (
        <div
          className={`p-3 rounded-xl border text-xs flex items-center justify-between ${
            feedback.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-red-50 border-red-200 text-red-800'
          }`}
        >
          <span>{feedback.text}</span>
          <button type="button" onClick={() => setFeedback(null)}><X className="w-3.5 h-3.5" /></button>
        </div>
      )}

      {tab === 'employees' && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-slate-900">Quadro de Colaboradores</h2>
            {canViewSensitive && (
              <button
                type="button"
                onClick={() => openEmpModal()}
                className="px-3.5 py-2 rounded-lg bg-blue-600 text-white text-xs font-bold hover:bg-blue-700 flex items-center gap-1.5"
              >
                <Plus className="w-4 h-4" /> Novo Funcionário
              </button>
            )}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="text-[11px] text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="text-left py-2.5 pr-3 font-semibold">Colaborador</th>
                  <th className="text-left py-2.5 px-2 font-semibold">CPF</th>
                  <th className="text-left py-2.5 px-2 font-semibold">Cargo / Depto</th>
                  <th className="text-center py-2.5 px-2 font-semibold">Vínculo</th>
                  <th className="text-right py-2.5 px-2 font-semibold">Salário Base</th>
                  <th className="text-left py-2.5 px-2 font-semibold">Pix / Banco</th>
                  <th className="text-center py-2.5 px-2 font-semibold">Situação</th>
                  <th className="text-right py-2.5 pl-2 font-semibold">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {employees.map((emp) => {
                  const st = STATUS_LABELS[emp.status];
                  return (
                    <tr key={emp.id} className="hover:bg-slate-50">
                      <td className="py-2.5 pr-3">
                        <p className="font-semibold text-slate-900">{emp.fullName}</p>
                        <p className="text-[11px] text-slate-500">Admissão: {formatDateBR(emp.admissionDate)}</p>
                      </td>
                      <td className="py-2.5 px-2 font-mono text-[11px] text-slate-700">{maskSensitive(emp.cpf, canViewSensitive)}</td>
                      <td className="py-2.5 px-2">
                        <p className="font-medium text-slate-800">{emp.roleTitle}</p>
                        <p className="text-[11px] text-slate-400">{emp.department}</p>
                      </td>
                      <td className="py-2.5 px-2 text-center font-semibold text-slate-700">{CONTRACT_LABELS[emp.contractType]}</td>
                      <td className="py-2.5 px-2 text-right font-mono font-bold tabular-nums">
                        {canViewSensitive ? formatBRL(emp.baseSalary) : '•••'}
                      </td>
                      <td className="py-2.5 px-2 text-[11px] text-slate-600">{maskSensitive(emp.pixKey || emp.bankName, canViewSensitive)}</td>
                      <td className="py-2.5 px-2 text-center">
                        <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${st.cls}`}>{st.label}</span>
                      </td>
                      <td className="py-2.5 pl-2 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setHistoryEmp(emp)}
                            className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100"
                            title="Histórico funcional"
                          >
                            <History className="w-3.5 h-3.5" />
                          </button>
                          {canViewSensitive && (
                            <button
                              type="button"
                              onClick={() => openEmpModal(emp)}
                              className="px-2.5 py-1 rounded-lg border border-slate-200 text-blue-700 font-semibold hover:bg-blue-50"
                            >
                              Editar
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {employees.length === 0 && (
                  <tr>
                    <td colSpan={8} className="py-10 text-center text-slate-400">
                      Nenhum colaborador cadastrado nesta empresa.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'events' && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-slate-900">Férias, Faltas, Horas Extras, Adiantamentos, Benefícios e 13º</h2>
            {canViewSensitive && (
              <button
                type="button"
                onClick={() => {
                  setEvEmployeeId(employees[0]?.id ?? '');
                  setEventModalOpen(true);
                }}
                className="px-3.5 py-2 rounded-lg bg-blue-600 text-white text-xs font-bold hover:bg-blue-700 flex items-center gap-1.5"
              >
                <Plus className="w-4 h-4" /> Registrar Ocorrência
              </button>
            )}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="text-[11px] text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="text-left py-2.5 pr-3 font-semibold">Colaborador</th>
                  <th className="text-left py-2.5 px-2 font-semibold">Tipo</th>
                  <th className="text-center py-2.5 px-2 font-semibold">Competência</th>
                  <th className="text-left py-2.5 px-2 font-semibold">Descrição</th>
                  <th className="text-right py-2.5 pl-2 font-semibold">Valor</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {hrEvents.map((ev) => (
                  <tr key={ev.id} className="hover:bg-slate-50">
                    <td className="py-2.5 pr-3 font-semibold text-slate-900">{ev.employeeName}</td>
                    <td className="py-2.5 px-2 font-medium text-blue-700">{HR_EVENT_TYPE_LABELS[ev.type]}</td>
                    <td className="py-2.5 px-2 text-center font-mono text-slate-600">{ev.referenceMonth}</td>
                    <td className="py-2.5 px-2 text-slate-600">{ev.description}</td>
                    <td className="py-2.5 pl-2 text-right font-mono font-bold tabular-nums">
                      {canViewSensitive ? formatBRL(ev.amount) : '•••'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'payroll' && (
        <div className="space-y-4">
          <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-start gap-2.5">
            <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
            <div>
              <p className="font-bold">Aviso Legal — Valores Estimados de Referência</p>
              <p>
                INSS, FGTS e IRRF são calculados como estimativas ilustrativas com base em alíquotas progressivas de referência. Sempre valide a folha final com seu contador/departamento pessoal antes do recolhimento ou transmissão ao eSocial.
              </p>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <label className="text-xs font-bold text-slate-700">Competência:</label>
                <input
                  type="month"
                  value={payrollMonth}
                  onChange={(e) => setPayrollMonth(e.target.value)}
                  className="px-3 py-1.5 border border-slate-200 rounded-lg text-xs font-mono"
                />
                {activeRun && (
                  <span className="px-2.5 py-1 rounded-full bg-slate-100 text-slate-700 text-[11px] font-bold uppercase">
                    Status: {activeRun.status === 'draft' ? 'Rascunho' : activeRun.status === 'reviewed' ? 'Revisada' : activeRun.status === 'approved' ? 'Aprovada' : 'Fechada'}
                  </span>
                )}
              </div>
              {canManagePayroll && (
                <button
                  type="button"
                  onClick={async () => {
                    await generatePayrollRun(payrollMonth);
                    setFeedback({ type: 'ok', text: `Prévia da folha ${payrollMonth} calculada a partir dos colaboradores e eventos.` });
                  }}
                  className="px-4 py-2 rounded-lg bg-navy-950 text-white text-xs font-bold hover:bg-navy-900"
                >
                  Gerar / Recalcular Folha
                </button>
              )}
            </div>

            {!activeRun ? (
              <p className="py-10 text-center text-xs text-slate-400">
                Nenhuma folha gerada para {payrollMonth}. Clique em "Gerar / Recalcular Folha".
              </p>
            ) : (
              <>
                <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                    <p className="text-slate-500">Total Bruto</p>
                    <p className="text-base font-bold font-mono text-slate-900 tabular-nums">{canViewSensitive ? formatBRL(activeRun.totalGross) : '•••'}</p>
                  </div>
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                    <p className="text-slate-500">INSS (est.)</p>
                    <p className="text-base font-bold font-mono text-amber-700 tabular-nums">{canViewSensitive ? formatBRL(activeRun.totalInss) : '•••'}</p>
                  </div>
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                    <p className="text-slate-500">FGTS 8% (est.)</p>
                    <p className="text-base font-bold font-mono text-blue-700 tabular-nums">{canViewSensitive ? formatBRL(activeRun.totalFgts) : '•••'}</p>
                  </div>
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                    <p className="text-slate-500">IRRF (est.)</p>
                    <p className="text-base font-bold font-mono text-red-700 tabular-nums">{canViewSensitive ? formatBRL(activeRun.totalIrrf) : '•••'}</p>
                  </div>
                  <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200">
                    <p className="text-emerald-800 font-semibold">Total Líquido</p>
                    <p className="text-base font-bold font-mono text-emerald-900 tabular-nums">{canViewSensitive ? formatBRL(activeRun.totalNet) : '•••'}</p>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="text-[11px] text-slate-500 border-b border-slate-200">
                      <tr>
                        <th className="text-left py-2 pr-3 font-semibold">Colaborador</th>
                        <th className="text-right py-2 px-2 font-semibold">Base + Extras</th>
                        <th className="text-right py-2 px-2 font-semibold">INSS / IRRF</th>
                        <th className="text-right py-2 px-2 font-semibold">FGTS</th>
                        <th className="text-right py-2 px-2 font-semibold">Descontos / Benef.</th>
                        <th className="text-right py-2 px-2 font-semibold">Líquido</th>
                        <th className="text-right py-2 pl-2 font-semibold">Holerite</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {activeRun.entries.map((ent) => (
                        <tr key={ent.employeeId} className="hover:bg-slate-50">
                          <td className="py-2.5 pr-3">
                            <p className="font-semibold text-slate-900">{ent.employeeName}</p>
                            <p className="text-[11px] text-slate-500">{ent.roleTitle} · {CONTRACT_LABELS[ent.contractType]}</p>
                          </td>
                          <td className="py-2.5 px-2 text-right font-mono tabular-nums">{canViewSensitive ? formatBRL(ent.grossSalary) : '•••'}</td>
                          <td className="py-2.5 px-2 text-right font-mono tabular-nums text-amber-800">
                            {canViewSensitive ? `${formatBRL(ent.inssEmployee)} / ${formatBRL(ent.irrfEmployee)}` : '•••'}
                          </td>
                          <td className="py-2.5 px-2 text-right font-mono tabular-nums text-blue-700">{canViewSensitive ? formatBRL(ent.fgtsEmployer) : '•••'}</td>
                          <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-600">
                            {canViewSensitive ? `-${formatBRL(ent.absencesDiscount + ent.advancesDiscount)} / +${formatBRL(ent.benefitsAmount)}` : '•••'}
                          </td>
                          <td className="py-2.5 px-2 text-right font-mono font-bold text-emerald-700 tabular-nums">{canViewSensitive ? formatBRL(ent.netSalary) : '•••'}</td>
                          <td className="py-2.5 pl-2 text-right">
                            <button
                              type="button"
                              disabled={!canViewSensitive}
                              onClick={() => setPayslipEntry(ent)}
                              className="px-2.5 py-1 rounded-lg border border-slate-200 text-slate-700 font-semibold hover:bg-slate-100 disabled:opacity-40 inline-flex items-center gap-1"
                            >
                              <FileText className="w-3.5 h-3.5" /> Ver
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="pt-3 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div className="flex items-center gap-2 text-slate-600">
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                    <span>
                      Status eSocial: <strong className="text-slate-900">Pendente de integração oficial</strong> (sem transmissão automática simulada).
                    </span>
                  </div>
                  {canManagePayroll && activeRun.status !== 'closed' && (
                    <div className="flex flex-wrap items-center gap-2">
                      <label className="flex items-center gap-1.5 text-[11px] text-slate-700">
                        <input
                          type="checkbox"
                          checked={disclaimerChecked || activeRun.disclaimerAccepted}
                          onChange={(e) => setDisclaimerChecked(e.target.checked)}
                        />
                        Ciente de validar com contador
                      </label>
                      <button
                        type="button"
                        onClick={() => void handlePayrollAction('reviewed')}
                        className="px-3 py-1.5 rounded-lg border border-slate-200 font-semibold hover:bg-slate-50"
                      >
                        Revisar
                      </button>
                      <button
                        type="button"
                        onClick={() => void handlePayrollAction('approved')}
                        className="px-3 py-1.5 rounded-lg border border-blue-200 bg-blue-50 text-blue-700 font-semibold"
                      >
                        Aprovar
                      </button>
                      <button
                        type="button"
                        onClick={() => void handlePayrollAction('closed')}
                        className="px-3.5 py-1.5 rounded-lg bg-emerald-600 text-white font-bold flex items-center gap-1"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" /> Fechar Folha
                      </button>
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Employee Modal */}
      {empModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 overflow-y-auto">
          <form onSubmit={(e) => void handleSaveEmployee(e)} className="bg-white rounded-2xl max-w-2xl w-full p-6 space-y-4 my-8 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 className="text-base font-bold text-slate-900">{editEmpId ? 'Editar Funcionário' : 'Novo Funcionário'}</h3>
              <button type="button" onClick={() => setEmpModalOpen(false)}><X className="w-4 h-4 text-slate-500" /></button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div className="sm:col-span-2">
                <label className="font-semibold text-slate-700 block mb-1">Nome Completo *</label>
                <input required value={fullName} onChange={(e) => setFullName(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-lg" />
              </div>
              <div>
                <label className="font-semibold text-slate-700 block mb-1">CPF *</label>
                <input required value={cpf} onChange={(e) => setCpf(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono" />
              </div>
              <div>
                <label className="font-semibold text-slate-700 block mb-1">E-mail *</label>
                <input required type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-lg" />
              </div>
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Telefone</label>
                <input value={phone} onChange={(e) => setPhone(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-lg" />
              </div>
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Admissão</label>
                <input type="date" value={admissionDate} onChange={(e) => setAdmissionDate(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-lg" />
              </div>
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Cargo</label>
                <input value={roleTitle} onChange={(e) => setRoleTitle(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-lg" />
              </div>
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Departamento</label>
                <input value={department} onChange={(e) => setDepartment(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-lg" />
              </div>
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Vínculo</label>
                <select value={contractType} onChange={(e) => setContractType(e.target.value as EmployeeContractType)} className="w-full px-3 py-2 border border-slate-200 rounded-lg">
                  {Object.entries(CONTRACT_LABELS).map(([k, v]) => (
                    <option key={k} value={k}>{v}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Salário Base (R$)</label>
                <input type="number" min={0} step="0.01" value={baseSalary} onChange={(e) => setBaseSalary(Number(e.target.value) || 0)} className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono tabular-nums" />
              </div>
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Dependentes IRRF</label>
                <input type="number" min={0} value={dependentsCount} onChange={(e) => setDependentsCount(Number(e.target.value) || 0)} className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono" />
              </div>
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Situação Contratual</label>
                <select value={empStatus} onChange={(e) => setEmpStatus(e.target.value as EmployeeStatus)} className="w-full px-3 py-2 border border-slate-200 rounded-lg">
                  <option value="active">Ativo</option>
                  <option value="vacation">Férias</option>
                  <option value="leave">Afastado</option>
                  <option value="terminated">Desligado</option>
                </select>
              </div>
              <div className="sm:col-span-3">
                <label className="font-semibold text-slate-700 block mb-1">Jornada</label>
                <input value={workSchedule} onChange={(e) => setWorkSchedule(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-lg" />
              </div>
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Banco</label>
                <input value={bankName} onChange={(e) => setBankName(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-lg" />
              </div>
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Agência / Conta</label>
                <div className="flex gap-1.5">
                  <input placeholder="Ag" value={bankAgency} onChange={(e) => setBankAgency(e.target.value)} className="w-20 px-2 py-2 border border-slate-200 rounded-lg font-mono" />
                  <input placeholder="Conta" value={bankAccount} onChange={(e) => setBankAccount(e.target.value)} className="flex-1 min-w-0 px-2 py-2 border border-slate-200 rounded-lg font-mono" />
                </div>
              </div>
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Chave Pix</label>
                <input value={pixKey} onChange={(e) => setPixKey(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-lg" />
              </div>
              <div className="sm:col-span-3">
                <label className="font-semibold text-slate-700 block mb-1">Observação no histórico funcional</label>
                <input value={historyNote} onChange={(e) => setHistoryNote(e.target.value)} placeholder="Ex.: Promoção salarial ou alteração de jornada" className="w-full px-3 py-2 border border-slate-200 rounded-lg" />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
              <button type="button" onClick={() => setEmpModalOpen(false)} className="px-4 py-2 text-xs font-semibold text-slate-600">Cancelar</button>
              <button type="submit" className="px-5 py-2 rounded-lg bg-blue-600 text-white text-xs font-bold">Salvar Funcionário</button>
            </div>
          </form>
        </div>
      )}

      {/* HR Event Modal */}
      {eventModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form onSubmit={(e) => void handleSaveEvent(e)} className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 className="text-base font-bold text-slate-900">Registrar Ocorrência RH</h3>
              <button type="button" onClick={() => setEventModalOpen(false)}><X className="w-4 h-4 text-slate-500" /></button>
            </div>
            <div className="space-y-3 text-xs">
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Colaborador</label>
                <select value={evEmployeeId} onChange={(e) => setEvEmployeeId(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-lg">
                  {employees.map((em) => (
                    <option key={em.id} value={em.id}>{em.fullName}</option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Tipo</label>
                  <select value={evType} onChange={(e) => setEvType(e.target.value as HrEventType)} className="w-full px-3 py-2 border border-slate-200 rounded-lg">
                    {Object.entries(HR_EVENT_TYPE_LABELS).map(([k, v]) => (
                      <option key={k} value={k}>{v}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Competência</label>
                  <input type="month" value={evMonth} onChange={(e) => setEvMonth(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Data</label>
                  <input type="date" value={evDate} onChange={(e) => setEvDate(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-lg" />
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Valor (R$)</label>
                  <input type="number" min={0} step="0.01" value={evAmount} onChange={(e) => setEvAmount(Number(e.target.value) || 0)} className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono tabular-nums" />
                </div>
              </div>
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Descrição</label>
                <input value={evDesc} onChange={(e) => setEvDesc(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-lg" />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
              <button type="button" onClick={() => setEventModalOpen(false)} className="px-4 py-2 text-xs font-semibold text-slate-600">Cancelar</button>
              <button type="submit" className="px-5 py-2 rounded-lg bg-blue-600 text-white text-xs font-bold">Salvar Ocorrência</button>
            </div>
          </form>
        </div>
      )}

      {/* Employee History Modal */}
      {historyEmp && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">Histórico Funcional</h3>
                <p className="text-xs text-slate-500">{historyEmp.fullName}</p>
              </div>
              <button type="button" onClick={() => setHistoryEmp(null)}><X className="w-4 h-4 text-slate-500" /></button>
            </div>
            <div className="max-h-72 overflow-y-auto space-y-2 text-xs">
              {historyEmp.history.map((h, i) => (
                <div key={i} className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <p className="font-bold text-slate-900">{h.action}</p>
                  <p className="text-slate-600">{h.details}</p>
                  <p className="text-[11px] text-slate-400 mt-0.5">{h.by} · {formatDateTimeBR(h.at)}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Payslip (Holerite) Modal */}
      {payslipEntry && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-xl w-full p-6 space-y-4 text-xs">
            <div className="flex justify-end no-print">
              <button type="button" onClick={() => setPayslipEntry(null)}><X className="w-4 h-4 text-slate-500" /></button>
            </div>
            <CompanyDocumentHeader
              company={data.companies.find((c) => c.id === activeCompanyId) ?? null}
              documentTitle="HOLERITE DEMONSTRATIVO"
              documentNumber={payrollMonth}
              subtitle="Valores estimativos de referência"
              compact
            />
            <div>
              <h3 className="text-base font-bold text-slate-900">{payslipEntry.employeeName}</h3>
              <p className="text-slate-500">{payslipEntry.roleTitle} · Competência {payrollMonth}</p>
            </div>
            <div className="border border-slate-200 rounded-xl divide-y divide-slate-100">
              <div className="p-2.5 flex justify-between"><span>Salário Base</span><strong className="font-mono">{formatBRL(payslipEntry.baseSalary)}</strong></div>
              <div className="p-2.5 flex justify-between"><span>Horas Extras + Adicionais</span><strong className="font-mono">{formatBRL(payslipEntry.overtimeAmount + payslipEntry.additionsAmount)}</strong></div>
              <div className="p-2.5 flex justify-between"><span>Benefícios (adicional)</span><strong className="font-mono text-emerald-700">+{formatBRL(payslipEntry.benefitsAmount)}</strong></div>
              <div className="p-2.5 flex justify-between"><span>INSS Empregado (estimativa)</span><strong className="font-mono text-red-600">-{formatBRL(payslipEntry.inssEmployee)}</strong></div>
              <div className="p-2.5 flex justify-between"><span>IRRF (estimativa)</span><strong className="font-mono text-red-600">-{formatBRL(payslipEntry.irrfEmployee)}</strong></div>
              <div className="p-2.5 flex justify-between"><span>Faltas / Adiantamentos</span><strong className="font-mono text-red-600">-{formatBRL(payslipEntry.absencesDiscount + payslipEntry.advancesDiscount)}</strong></div>
              <div className="p-2.5 flex justify-between bg-slate-50"><span>FGTS (depósito patronal 8% est.)</span><strong className="font-mono text-blue-700">{formatBRL(payslipEntry.fgtsEmployer)}</strong></div>
              <div className="p-3 flex justify-between bg-emerald-50 text-sm font-bold text-emerald-900">
                <span>Salário Líquido Estimado</span>
                <span className="font-mono">{formatBRL(payslipEntry.netSalary)}</span>
              </div>
            </div>
            <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 p-2 rounded-lg">
              Valores sujeitos à conferência contábil e jurídica antes do pagamento oficial ou envio ao eSocial.
            </p>
            <CompanyDocumentFooter company={data.companies.find((c) => c.id === activeCompanyId) ?? null} />
            <div className="flex justify-end gap-2 no-print">
              <button type="button" onClick={() => window.print()} className="px-4 py-2 rounded-lg bg-navy-950 text-white font-bold flex items-center gap-1.5">
                <Printer className="w-3.5 h-3.5" /> Imprimir Holerite
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
