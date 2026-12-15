import { Employee } from '../types/hr';

const SEED_TIMESTAMP = '2026-05-01T00:00:00.000Z';

const MAY_2026_ACTIVE_EMPLOYEES: Array<{
  code: string;
  name: string;
  designation: string;
}> = [
  { code: '69676', name: 'Atul Gaur', designation: '' },
  { code: '8685', name: 'Amit Oza', designation: 'SR .MANAGER IT & ADMIN' },
  { code: '34973', name: 'Anil Bhushan Bagati', designation: 'GM Telecom OPS' },
  { code: '58560', name: 'Chandra Gopal', designation: '' },
  { code: '40115', name: 'Dharmendra Patidar', designation: 'Hr Excutive' },
  { code: '23717', name: 'Gordhan Lal Bamer', designation: 'OFFICE BOY' },
  { code: '71891', name: 'Jyoti Chouhan', designation: 'Asst' },
  { code: '6399', name: 'krushita Gaikwad', designation: '' },
  { code: '58032', name: 'Nandan Manake', designation: '' },
  { code: '34245', name: 'Parul khurana', designation: 'EA TO MD' },
  { code: '70541', name: 'Pooja Sharma', designation: 'HR MANAGER' },
  { code: '62882', name: 'Praveen Gupta', designation: '' },
  { code: '28446', name: 'Rajesh Pillai', designation: 'MANAGER ACCOUNTS' },
  { code: '39704', name: 'Rohit Gupta', designation: '' },
  { code: '56169', name: 'Rohit Pandey', designation: '' },
  { code: '58858', name: 'Sachin Jain', designation: 'SR. EXECUTIVE MIS' },
  { code: '16418', name: 'Sachin Modi', designation: 'GM Sales - Ops' },
  { code: '222', name: 'Sanjay', designation: 'Driver' },
  { code: '53011', name: 'sanjay yadav', designation: '' },
  { code: '39267', name: 'Shailendra Mishra', designation: '' },
  { code: '23484', name: 'Shailesh Bidwal', designation: 'Sr. MANAGER Compliance' },
  { code: '24092', name: 'SHREEKRISHNA PARMAR', designation: 'SR. EXECUTIVE ACCOUNTS' },
  { code: '57927', name: 'SHUBHAM HINGVASIYA', designation: 'BACK Office' },
  { code: '69034', name: 'HARSH SHARMA', designation: '' },
  { code: '67193', name: 'Vasudev Moyade', designation: '' },
  { code: '42228', name: 'Vikram Singh', designation: '' },
  { code: '45187', name: 'Yogesh Tiwari', designation: '' },
  { code: '71985', name: 'Naresh Sisodiya', designation: '' },
  { code: '72214', name: 'surya kumar', designation: '' },
  { code: '230402', name: 'Palash Thorat', designation: '' },
  { code: '1384', name: 'Sunil Sharma', designation: '' },
  { code: '72820', name: 'Kishor prajapat', designation: '' },
  { code: '432000', name: 'SURBHI', designation: '' },
  { code: '66605', name: 'FULCHAND', designation: '' },
  { code: '72894', name: 'Abhinay Nayak', designation: '' },
  { code: '66652', name: 'Ashwani Chaurasia', designation: '' },
  { code: '67237', name: 'Arpita', designation: '' },
  { code: '67935', name: 'Abhay', designation: '' },
  { code: '68118', name: 'RAJKUMAR YADAV', designation: '' },
  { code: '68216', name: 'MOHIT RJPUT', designation: '' },
  { code: '68570', name: 'SUMIT RANA', designation: '' },
  { code: '68663', name: 'GAURAV SINGH', designation: '' },
  { code: '73695', name: 'PANKAJ GEHLOD', designation: '' },
];

export function createSeedEmployees(): Employee[] {
  return MAY_2026_ACTIVE_EMPLOYEES.map((item) => ({
    id: `emp_${item.code}`,
    code: item.code,
    name: item.name,
    joiningDate: '',
    department: '',
    designation: item.designation,
    branch: '',
    status: 'Active',
    relievingDate: '',
    remarks: 'Imported from May 2026 HR Master reference',
    createdAt: SEED_TIMESTAMP,
    updatedAt: SEED_TIMESTAMP,
  }));
}

export const ATTENDANCE_POLICY_RULES = [
  {
    parameter: 'Standard Office Shift',
    rule: '09:30 AM In-Time to 06:30 PM Out-Time',
    note: 'Reference baseline for HR manual review',
  },
  {
    parameter: 'Late Coming (LC)',
    rule: 'In-Time strictly after 09:45 AM (09:46 AM – 10:14 AM)',
    note: '15-minute grace window up to 09:45 AM',
  },
  {
    parameter: 'Early Going (EG)',
    rule: 'Out-Time before 06:30 PM',
    note: 'Tracked in daily manual status entry',
  },
  {
    parameter: 'Short Leave (SHL)',
    rule: 'In-Time between 10:15 AM and 12:30 PM',
    note: 'Counted in SHL + EG summary column',
  },
  {
    parameter: 'Half Day (HD)',
    rule: 'In-Time after 12:30 PM',
    note: 'Counts as 0.5 Present + 0.5 Leave in summary formulas',
  },
  {
    parameter: 'Relaxation Allowance',
    rule: '3 SHL + 3 Relaxation (6 total monthly allowance)',
    note: 'Summary column AQ compares (LC + EG + SHL) - 6',
  },
  {
    parameter: 'Penalty Threshold',
    rule: 'Penalty triggered at count 8',
    note: 'HR enters Penalty & Remark manually in columns AS & AT',
  },
  {
    parameter: 'Annual Leave Accrual',
    rule: '1.9 leaves/month (23 leaves/year); 15th/16th joining cutoff rule',
    note: 'Policy reference only — daily Total row stays blank in export',
  },
];
