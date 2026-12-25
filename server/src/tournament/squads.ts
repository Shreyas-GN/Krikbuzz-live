/**
 * Teams and squads for the simulated tournaments. Names are real players, but every match in the app
 * is simulated and all statistics are derived from those simulated deliveries, never from real careers.
 *
 * A squad lists the playing XI first, in batting order, then four reserves.
 */
export type Role = 'BAT' | 'WK' | 'AR' | 'BOWL';
export type Gender = 'men' | 'women';

export interface Player {
  name: string;
  /** Scoreboard name, e.g. "R. Sharma". Ball records store this. */
  short: string;
  role: Role;
  battingHand: 'R' | 'L';
  bowling: string;
  captain?: boolean;
  keeper?: boolean;
}

export interface Team {
  code: string;
  /** Display code without the women's suffix, e.g. "IND" for INDW. */
  short: string;
  name: string;
  gender: Gender;
  color: string;
  squad: Player[];
}

type Row = [name: string, role: Role, hand: 'R' | 'L', bowling: string, flags?: string];

const BOWLING_LABEL: Record<string, string> = {
  RF: 'Right-arm fast',
  RFM: 'Right-arm fast-medium',
  RM: 'Right-arm medium',
  LF: 'Left-arm fast',
  LFM: 'Left-arm fast-medium',
  LM: 'Left-arm medium',
  ROB: 'Right-arm off-spin',
  RLB: 'Right-arm leg-spin',
  SLA: 'Left-arm orthodox',
  LWS: 'Left-arm wrist-spin',
  '': 'Does not bowl',
};

export const bowlingLabel = (code: string): string => BOWLING_LABEL[code] ?? code;

export function shortName(full: string): string {
  const [first, ...rest] = full.split(' ');
  return rest.length === 0 ? first : `${first[0]}. ${rest.join(' ')}`;
}

function squad(rows: Row[]): Player[] {
  return rows.map(([name, role, battingHand, bowling, flags = '']) => ({
    name,
    short: shortName(name),
    role,
    battingHand,
    bowling,
    captain: flags.includes('c') || undefined,
    keeper: flags.includes('k') || role === 'WK' || undefined,
  }));
}

function team(code: string, short: string, name: string, gender: Gender, color: string, rows: Row[]): Team {
  return { code, short, name, gender, color, squad: squad(rows) };
}

export const TEAMS: Team[] = [
  team('IND', 'IND', 'India', 'men', '#2f6bff', [
    ['Rohit Sharma', 'BAT', 'R', '', 'c'],
    ['Yashasvi Jaiswal', 'BAT', 'L', ''],
    ['Virat Kohli', 'BAT', 'R', ''],
    ['Suryakumar Yadav', 'BAT', 'R', ''],
    ['Rishabh Pant', 'WK', 'L', ''],
    ['Hardik Pandya', 'AR', 'R', 'RFM'],
    ['Ravindra Jadeja', 'AR', 'L', 'SLA'],
    ['Axar Patel', 'AR', 'L', 'SLA'],
    ['Kuldeep Yadav', 'BOWL', 'L', 'LWS'],
    ['Jasprit Bumrah', 'BOWL', 'R', 'RF'],
    ['Mohammed Siraj', 'BOWL', 'R', 'RF'],
    ['Shubman Gill', 'BAT', 'R', ''],
    ['Arshdeep Singh', 'BOWL', 'L', 'LFM'],
    ['Washington Sundar', 'AR', 'L', 'ROB'],
    ['Yuzvendra Chahal', 'BOWL', 'R', 'RLB'],
  ]),
  team('AUS', 'AUS', 'Australia', 'men', '#f2b705', [
    ['Travis Head', 'BAT', 'L', ''],
    ['Mitchell Marsh', 'AR', 'R', 'RFM'],
    ['Steve Smith', 'BAT', 'R', ''],
    ['Glenn Maxwell', 'AR', 'R', 'ROB'],
    ['Marcus Stoinis', 'AR', 'R', 'RFM'],
    ['Tim David', 'BAT', 'R', ''],
    ['Matthew Wade', 'WK', 'L', ''],
    ['Pat Cummins', 'BOWL', 'R', 'RF', 'c'],
    ['Mitchell Starc', 'BOWL', 'L', 'LF'],
    ['Adam Zampa', 'BOWL', 'R', 'RLB'],
    ['Josh Hazlewood', 'BOWL', 'R', 'RFM'],
    ['David Warner', 'BAT', 'L', ''],
    ['Josh Inglis', 'WK', 'R', ''],
    ['Sean Abbott', 'BOWL', 'R', 'RFM'],
    ['Cameron Green', 'AR', 'R', 'RFM'],
  ]),
  team('ENG', 'ENG', 'England', 'men', '#d4213d', [
    ['Phil Salt', 'BAT', 'R', ''],
    ['Jos Buttler', 'WK', 'R', '', 'c'],
    ['Will Jacks', 'AR', 'R', 'ROB'],
    ['Jonny Bairstow', 'BAT', 'R', ''],
    ['Harry Brook', 'BAT', 'R', ''],
    ['Liam Livingstone', 'AR', 'R', 'RLB'],
    ['Moeen Ali', 'AR', 'L', 'ROB'],
    ['Sam Curran', 'AR', 'L', 'LFM'],
    ['Jofra Archer', 'BOWL', 'R', 'RF'],
    ['Adil Rashid', 'BOWL', 'R', 'RLB'],
    ['Mark Wood', 'BOWL', 'R', 'RF'],
    ['Ben Duckett', 'BAT', 'L', ''],
    ['Chris Jordan', 'BOWL', 'R', 'RFM'],
    ['Reece Topley', 'BOWL', 'L', 'LFM'],
    ['Tom Hartley', 'BOWL', 'L', 'SLA'],
  ]),
  team('NZ', 'NZ', 'New Zealand', 'men', '#8a9199', [
    ['Finn Allen', 'BAT', 'R', ''],
    ['Devon Conway', 'WK', 'L', ''],
    ['Kane Williamson', 'BAT', 'R', '', 'c'],
    ['Daryl Mitchell', 'AR', 'R', 'RM'],
    ['Glenn Phillips', 'AR', 'R', 'ROB'],
    ['Mark Chapman', 'BAT', 'L', ''],
    ['Michael Bracewell', 'AR', 'R', 'ROB'],
    ['Mitchell Santner', 'AR', 'L', 'SLA'],
    ['Tim Southee', 'BOWL', 'R', 'RFM'],
    ['Lockie Ferguson', 'BOWL', 'R', 'RF'],
    ['Trent Boult', 'BOWL', 'L', 'LFM'],
    ['Rachin Ravindra', 'AR', 'L', 'SLA'],
    ['Matt Henry', 'BOWL', 'R', 'RFM'],
    ['Ish Sodhi', 'BOWL', 'R', 'RLB'],
    ['Tom Latham', 'WK', 'L', ''],
  ]),
  team('PAK', 'PAK', 'Pakistan', 'men', '#2e8b57', [
    ['Mohammad Rizwan', 'WK', 'R', ''],
    ['Babar Azam', 'BAT', 'R', '', 'c'],
    ['Fakhar Zaman', 'BAT', 'L', ''],
    ['Usman Khan', 'BAT', 'L', ''],
    ['Iftikhar Ahmed', 'AR', 'R', 'ROB'],
    ['Shadab Khan', 'AR', 'R', 'RLB'],
    ['Imad Wasim', 'AR', 'L', 'SLA'],
    ['Shaheen Afridi', 'BOWL', 'L', 'LF'],
    ['Naseem Shah', 'BOWL', 'R', 'RF'],
    ['Haris Rauf', 'BOWL', 'R', 'RF'],
    ['Abrar Ahmed', 'BOWL', 'R', 'RLB'],
    ['Saim Ayub', 'BAT', 'L', ''],
    ['Mohammad Amir', 'BOWL', 'L', 'LFM'],
    ['Mohammad Nawaz', 'AR', 'L', 'SLA'],
    ['Azam Khan', 'WK', 'R', ''],
  ]),
  team('SA', 'SA', 'South Africa', 'men', '#0f9d7a', [
    ['Quinton de Kock', 'WK', 'L', ''],
    ['Reeza Hendricks', 'BAT', 'R', ''],
    ['Aiden Markram', 'BAT', 'R', '', 'c'],
    ['Tristan Stubbs', 'BAT', 'R', ''],
    ['Heinrich Klaasen', 'WK', 'R', ''],
    ['David Miller', 'BAT', 'L', ''],
    ['Marco Jansen', 'AR', 'L', 'LF'],
    ['Keshav Maharaj', 'BOWL', 'L', 'SLA'],
    ['Kagiso Rabada', 'BOWL', 'R', 'RF'],
    ['Anrich Nortje', 'BOWL', 'R', 'RF'],
    ['Tabraiz Shamsi', 'BOWL', 'L', 'LWS'],
    ['Rassie van der Dussen', 'BAT', 'R', ''],
    ['Lungi Ngidi', 'BOWL', 'R', 'RFM'],
    ['Gerald Coetzee', 'BOWL', 'R', 'RF'],
    ['Andile Phehlukwayo', 'AR', 'R', 'RM'],
  ]),
  team('INDW', 'IND', 'India Women', 'women', '#2f6bff', [
    ['Smriti Mandhana', 'BAT', 'L', ''],
    ['Shafali Verma', 'BAT', 'R', ''],
    ['Harmanpreet Kaur', 'AR', 'R', 'ROB', 'c'],
    ['Jemimah Rodrigues', 'BAT', 'R', ''],
    ['Richa Ghosh', 'WK', 'R', ''],
    ['Deepti Sharma', 'AR', 'L', 'ROB'],
    ['Pooja Vastrakar', 'AR', 'R', 'RM'],
    ['Radha Yadav', 'BOWL', 'L', 'SLA'],
    ['Renuka Singh', 'BOWL', 'R', 'RM'],
    ['Shreyanka Patil', 'BOWL', 'R', 'ROB'],
    ['Arundhati Reddy', 'BOWL', 'R', 'RM'],
    ['Yastika Bhatia', 'WK', 'L', ''],
    ['Amanjot Kaur', 'AR', 'R', 'RM'],
    ['Titas Sadhu', 'BOWL', 'R', 'RM'],
    ['Sneh Rana', 'AR', 'R', 'ROB'],
  ]),
  team('AUSW', 'AUS', 'Australia Women', 'women', '#f2b705', [
    ['Alyssa Healy', 'WK', 'R', '', 'c'],
    ['Beth Mooney', 'BAT', 'L', ''],
    ['Phoebe Litchfield', 'BAT', 'L', ''],
    ['Ellyse Perry', 'AR', 'R', 'RM'],
    ['Tahlia McGrath', 'AR', 'R', 'RM'],
    ['Ashleigh Gardner', 'AR', 'R', 'ROB'],
    ['Annabel Sutherland', 'AR', 'R', 'RM'],
    ['Grace Harris', 'AR', 'R', 'ROB'],
    ['Georgia Wareham', 'BOWL', 'R', 'RLB'],
    ['Megan Schutt', 'BOWL', 'R', 'RM'],
    ['Darcie Brown', 'BOWL', 'R', 'RF'],
    ['Kim Garth', 'BOWL', 'R', 'RM'],
    ['Alana King', 'BOWL', 'R', 'RLB'],
    ['Sophie Molineux', 'AR', 'L', 'SLA'],
    ['Jess Jonassen', 'AR', 'L', 'SLA'],
  ]),
  team('ENGW', 'ENG', 'England Women', 'women', '#d4213d', [
    ['Tammy Beaumont', 'BAT', 'R', ''],
    ['Danni Wyatt', 'BAT', 'R', ''],
    ['Heather Knight', 'BAT', 'R', 'ROB', 'c'],
    ['Nat Sciver-Brunt', 'AR', 'R', 'RM'],
    ['Amy Jones', 'WK', 'R', ''],
    ['Alice Capsey', 'AR', 'R', 'ROB'],
    ['Sophia Dunkley', 'BAT', 'R', ''],
    ['Sophie Ecclestone', 'BOWL', 'L', 'SLA'],
    ['Charlie Dean', 'BOWL', 'R', 'ROB'],
    ['Lauren Bell', 'BOWL', 'R', 'RF'],
    ['Sarah Glenn', 'BOWL', 'R', 'RLB'],
    ['Freya Kemp', 'AR', 'L', 'LM'],
    ['Lauren Filer', 'BOWL', 'R', 'RF'],
    ['Maia Bouchier', 'BAT', 'R', ''],
    ['Em Arlott', 'BOWL', 'R', 'RM'],
  ]),
  team('NZW', 'NZ', 'New Zealand Women', 'women', '#8a9199', [
    ['Suzie Bates', 'BAT', 'R', ''],
    ['Sophie Devine', 'AR', 'R', 'RM', 'c'],
    ['Georgia Plimmer', 'BAT', 'R', ''],
    ['Amelia Kerr', 'AR', 'R', 'RLB'],
    ['Maddy Green', 'BAT', 'R', ''],
    ['Brooke Halliday', 'BAT', 'R', ''],
    ['Izzy Gaze', 'WK', 'R', ''],
    ['Lea Tahuhu', 'BOWL', 'R', 'RF'],
    ['Eden Carson', 'BOWL', 'L', 'SLA'],
    ['Rosemary Mair', 'BOWL', 'R', 'RM'],
    ['Jess Kerr', 'BOWL', 'R', 'RLB'],
    ['Lauren Down', 'BAT', 'R', ''],
    ['Hannah Rowe', 'AR', 'R', 'RM'],
    ['Fran Jonas', 'BOWL', 'L', 'SLA'],
    ['Polly Inglis', 'WK', 'R', ''],
  ]),
  team('SAW', 'SA', 'South Africa Women', 'women', '#0f9d7a', [
    ['Laura Wolvaardt', 'BAT', 'R', '', 'c'],
    ['Tazmin Brits', 'BAT', 'R', ''],
    ['Anneke Bosch', 'BAT', 'R', ''],
    ['Marizanne Kapp', 'AR', 'R', 'RM'],
    ['Sune Luus', 'AR', 'R', 'RLB'],
    ['Chloe Tryon', 'AR', 'L', 'SLA'],
    ['Annerie Dercksen', 'AR', 'R', 'RM'],
    ['Sinalo Jafta', 'WK', 'R', ''],
    ['Nadine de Klerk', 'AR', 'R', 'RM'],
    ['Ayabonga Khaka', 'BOWL', 'R', 'RM'],
    ['Nonkululeko Mlaba', 'BOWL', 'L', 'SLA'],
    ['Masabata Klaas', 'BOWL', 'R', 'RM'],
    ['Tumi Sekhukhune', 'BOWL', 'R', 'RM'],
    ['Eliz-Mari Marx', 'AR', 'R', 'RM'],
    ['Karabo Meso', 'WK', 'R', ''],
  ]),
];

const TEAM_BY_CODE = new Map(TEAMS.map((t) => [t.code, t]));

export const getTeam = (code: string): Team | undefined => TEAM_BY_CODE.get(code);

export const PLAYING_XI_SIZE = 11;
export const BOWLERS_USED = 5;

/** Playing XI in batting order. */
export const playingXI = (t: Team): Player[] => t.squad.slice(0, PLAYING_XI_SIZE);

/** The five bowlers an innings rotates through: specialists first, then all-rounders, in squad order. */
export function attackOf(t: Team): Player[] {
  const xi = playingXI(t);
  const specialists = xi.filter((p) => p.role === 'BOWL');
  const allRounders = xi.filter((p) => p.role === 'AR');
  return [...specialists, ...allRounders].slice(0, BOWLERS_USED);
}

export const slugOf = (p: Player): string =>
  p.name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
