// Enterprise Branch & Subject Configuration
// MNC-level subject mapping by branch

export interface Subject {
  id: string;
  name: string;
  code: string;
  semester?: number;
}

export interface BranchConfig {
  id: string;
  name: string;
  shortName: string;
  subjects: Subject[];
}

// Branch-wise subject mappings
export const BRANCH_SUBJECTS: Record<string, BranchConfig> = {
  CSE: {
    id: 'CSE',
    name: 'Computer Science & Engineering',
    shortName: 'CSE',
    subjects: [
      { id: 'cse_ds', name: 'Data Structures', code: 'CS201' },
      { id: 'cse_algo', name: 'Algorithms', code: 'CS301' },
      { id: 'cse_os', name: 'Operating Systems', code: 'CS302' },
      { id: 'cse_dbms', name: 'Database Management', code: 'CS303' },
      { id: 'cse_cn', name: 'Computer Networks', code: 'CS401' },
      { id: 'cse_se', name: 'Software Engineering', code: 'CS402' },
      { id: 'cse_ml', name: 'Machine Learning', code: 'CS501' },
      { id: 'cse_ai', name: 'Artificial Intelligence', code: 'CS502' },
      { id: 'cse_web', name: 'Web Technologies', code: 'CS403' },
      { id: 'cse_cyber', name: 'Cyber Security', code: 'CS503' }
    ]
  },
  ECE: {
    id: 'ECE',
    name: 'Electronics & Communication Engineering',
    shortName: 'ECE',
    subjects: [
      { id: 'ece_analog', name: 'Analog Electronics', code: 'EC201' },
      { id: 'ece_digital', name: 'Digital Electronics', code: 'EC202' },
      { id: 'ece_signals', name: 'Signals & Systems', code: 'EC301' },
      { id: 'ece_comm', name: 'Communication Systems', code: 'EC302' },
      { id: 'ece_vlsi', name: 'VLSI Design', code: 'EC401' },
      { id: 'ece_embed', name: 'Embedded Systems', code: 'EC402' },
      { id: 'ece_micro', name: 'Microprocessors', code: 'EC303' },
      { id: 'ece_antenna', name: 'Antenna & Wave Propagation', code: 'EC403' },
      { id: 'ece_dsp', name: 'Digital Signal Processing', code: 'EC501' },
      { id: 'ece_iot', name: 'IoT Systems', code: 'EC502' }
    ]
  },
  ECS: {
    id: 'ECS',
    name: 'Electronics & Computer Science',
    shortName: 'ECS',
    subjects: [
      { id: 'ecs_prog', name: 'Programming Fundamentals', code: 'ECS201' },
      { id: 'ecs_digital', name: 'Digital Logic Design', code: 'ECS202' },
      { id: 'ecs_micro', name: 'Microcontrollers', code: 'ECS301' },
      { id: 'ecs_embedded', name: 'Embedded Programming', code: 'ECS302' },
      { id: 'ecs_network', name: 'Network Security', code: 'ECS401' },
      { id: 'ecs_hardware', name: 'Hardware Design', code: 'ECS402' },
      { id: 'ecs_robotics', name: 'Robotics', code: 'ECS501' },
      { id: 'ecs_automation', name: 'Industrial Automation', code: 'ECS502' }
    ]
  },
  MECH: {
    id: 'MECH',
    name: 'Mechanical Engineering',
    shortName: 'MECH',
    subjects: [
      { id: 'me_thermo', name: 'Thermodynamics', code: 'ME201' },
      { id: 'me_fluid', name: 'Fluid Mechanics', code: 'ME202' },
      { id: 'me_som', name: 'Strength of Materials', code: 'ME301' },
      { id: 'me_tom', name: 'Theory of Machines', code: 'ME302' },
      { id: 'me_mfg', name: 'Manufacturing Processes', code: 'ME401' },
      { id: 'me_ht', name: 'Heat Transfer', code: 'ME402' },
      { id: 'me_md', name: 'Machine Design', code: 'ME501' },
      { id: 'me_cad', name: 'CAD/CAM', code: 'ME502' },
      { id: 'me_auto', name: 'Automobile Engineering', code: 'ME503' },
      { id: 'me_rac', name: 'Refrigeration & AC', code: 'ME504' }
    ]
  },
  CIVIL: {
    id: 'CIVIL',
    name: 'Civil Engineering',
    shortName: 'CIVIL',
    subjects: [
      { id: 'ce_survey', name: 'Surveying', code: 'CE201' },
      { id: 'ce_structure', name: 'Structural Analysis', code: 'CE301' },
      { id: 'ce_soil', name: 'Soil Mechanics', code: 'CE302' },
      { id: 'ce_concrete', name: 'Concrete Technology', code: 'CE303' },
      { id: 'ce_water', name: 'Water Resources', code: 'CE401' },
      { id: 'ce_transport', name: 'Transportation Engineering', code: 'CE402' },
      { id: 'ce_env', name: 'Environmental Engineering', code: 'CE501' },
      { id: 'ce_const', name: 'Construction Management', code: 'CE502' },
      { id: 'ce_design', name: 'Structural Design', code: 'CE503' },
      { id: 'ce_geo', name: 'Geotechnical Engineering', code: 'CE504' }
    ]
  },
  EEE: {
    id: 'EEE',
    name: 'Electrical & Electronics Engineering',
    shortName: 'EEE',
    subjects: [
      { id: 'eee_circuits', name: 'Circuit Analysis', code: 'EE201' },
      { id: 'eee_machines', name: 'Electrical Machines', code: 'EE301' },
      { id: 'eee_power', name: 'Power Systems', code: 'EE302' },
      { id: 'eee_control', name: 'Control Systems', code: 'EE401' },
      { id: 'eee_drives', name: 'Electric Drives', code: 'EE402' },
      { id: 'eee_pe', name: 'Power Electronics', code: 'EE501' },
      { id: 'eee_hv', name: 'High Voltage Engineering', code: 'EE502' },
      { id: 'eee_protect', name: 'Protection Systems', code: 'EE503' }
    ]
  },
  AI_ML: {
    id: 'AI_ML',
    name: 'Artificial Intelligence & Machine Learning',
    shortName: 'AI/ML',
    subjects: [
      { id: 'ai_python', name: 'Python Programming', code: 'AI201' },
      { id: 'ai_stats', name: 'Statistics for ML', code: 'AI202' },
      { id: 'ai_ml', name: 'Machine Learning', code: 'AI301' },
      { id: 'ai_dl', name: 'Deep Learning', code: 'AI302' },
      { id: 'ai_nlp', name: 'Natural Language Processing', code: 'AI401' },
      { id: 'ai_cv', name: 'Computer Vision', code: 'AI402' },
      { id: 'ai_rl', name: 'Reinforcement Learning', code: 'AI501' },
      { id: 'ai_genai', name: 'Generative AI', code: 'AI502' },
      { id: 'ai_ethics', name: 'AI Ethics & Safety', code: 'AI503' },
      { id: 'ai_deploy', name: 'ML Deployment', code: 'AI504' }
    ]
  },
  DATA_SCIENCE: {
    id: 'DATA_SCIENCE',
    name: 'Data Science',
    shortName: 'DS',
    subjects: [
      { id: 'ds_python', name: 'Python for Data Science', code: 'DS201' },
      { id: 'ds_stats', name: 'Statistical Methods', code: 'DS202' },
      { id: 'ds_mining', name: 'Data Mining', code: 'DS301' },
      { id: 'ds_viz', name: 'Data Visualization', code: 'DS302' },
      { id: 'ds_big', name: 'Big Data Analytics', code: 'DS401' },
      { id: 'ds_ml', name: 'ML for Data Science', code: 'DS402' },
      { id: 'ds_cloud', name: 'Cloud Computing', code: 'DS501' },
      { id: 'ds_spark', name: 'Apache Spark', code: 'DS502' },
      { id: 'ds_bi', name: 'Business Intelligence', code: 'DS503' },
      { id: 'ds_ethics', name: 'Data Ethics', code: 'DS504' }
    ]
  }
};

// Get all branches
export const getAllBranches = (): string[] => {
  return Object.keys(BRANCH_SUBJECTS);
};

// Get branch config
export const getBranchConfig = (branchId: string): BranchConfig | undefined => {
  return BRANCH_SUBJECTS[branchId];
};

// Get subjects for a branch
export const getSubjectsForBranch = (branchId: string): Subject[] => {
  return BRANCH_SUBJECTS[branchId]?.subjects || [];
};

// Get subject by ID
export const getSubjectById = (branchId: string, subjectId: string): Subject | undefined => {
  return BRANCH_SUBJECTS[branchId]?.subjects.find(s => s.id === subjectId);
};

// Get subject names for a branch
export const getSubjectNamesForBranch = (branchId: string): string[] => {
  return getSubjectsForBranch(branchId).map(s => s.name);
};

// Year options
export const YEAR_OPTIONS = [
  { id: '1st Year', name: '1st Year' },
  { id: '2nd Year', name: '2nd Year' },
  { id: '3rd Year', name: '3rd Year' },
  { id: '4th Year', name: '4th Year' }
];

// Common subjects across all branches
export const COMMON_SUBJECTS: Subject[] = [
  { id: 'common_math', name: 'Engineering Mathematics', code: 'MA101' },
  { id: 'common_physics', name: 'Engineering Physics', code: 'PH101' },
  { id: 'common_chem', name: 'Engineering Chemistry', code: 'CH101' },
  { id: 'common_english', name: 'Technical English', code: 'EN101' },
  { id: 'common_workshop', name: 'Workshop Practice', code: 'WS101' },
  { id: 'common_drawing', name: 'Engineering Drawing', code: 'ED101' }
];

// Get all subjects for a branch including common subjects
export const getAllSubjectsForBranch = (branchId: string): Subject[] => {
  const branchSubjects = getSubjectsForBranch(branchId);
  return [...COMMON_SUBJECTS, ...branchSubjects];
};
