const { passwordHash, encryptField, hashLookup } = require('./crypto-utils');

function theorySyllabus(modules) {
  return JSON.stringify(modules.map((m, i) => ({
    module_no: i + 1,
    title: m.title || `Module ${i + 1}`,
    content: m.content || `Detailed lecture topics and concepts for Module ${i + 1}.`
  })));
}

function labSyllabus(experiments) {
  return JSON.stringify(experiments.map((e, i) => ({
    experiment_no: i + 1,
    title: typeof e === 'string' ? e : e.title,
    description: typeof e === 'string' ? `Laboratory exercise and performance verification.` : (e.description || '')
  })));
}

function seed(db) {
  const exec = (sql, ...p) => db.prepare(sql).run(...p);
  db.exec('PRAGMA foreign_keys = OFF;');
  db.exec('BEGIN IMMEDIATE');
  try {
    // 1. Institution
    exec("INSERT OR IGNORE INTO institutions(id,code,name) VALUES(1,'IET-CALICUT','IET One - University of Calicut')");

    // 2. Departments: 6 Academic Branches (CS, EC, EP, EE, ME, PT) + Protected General Department (EN)
    exec(`INSERT OR REPLACE INTO departments(id,institution_id,code,name,is_general,department_type,status) VALUES
      (1,1,'CS','Computer Science & Engineering',0,'ACADEMIC_BRANCH','ACTIVE'),
      (2,1,'EN','General Department',1,'GENERAL','ACTIVE'),
      (3,1,'EC','Electronics & Communication Engineering',0,'ACADEMIC_BRANCH','ACTIVE'),
      (4,1,'EP','Electronics & Instrumentation',0,'ACADEMIC_BRANCH','ACTIVE'),
      (5,1,'EE','Electrical & Electronics Engineering',0,'ACADEMIC_BRANCH','ACTIVE'),
      (6,1,'ME','Mechanical Engineering',0,'ACADEMIC_BRANCH','ACTIVE'),
      (7,1,'PT','Printing Technology',0,'ACADEMIC_BRANCH','ACTIVE')`);

    // 3. Roles and Permissions
    for (const [code, name, scope] of [
      ['INSTITUTION_ADMIN','Institution Admin','INSTITUTION'],
      ['PRINCIPAL','Principal','INSTITUTION'],
      ['DEPARTMENT_HEAD','Department Head','DEPARTMENT'],
      ['FACULTY','Faculty','INSTITUTION'],
      ['CLASS_TUTOR','Class Tutor','CLASS'],
      ['STUDENT','Student','SELF']
    ]) {
      exec('INSERT OR IGNORE INTO roles(code,name,scope_kind) VALUES(?,?,?)', code, name, scope);
    }

    const perms = [
      ['academic.configure','Configure academic structure'],
      ['accounts.manage','Manage accounts and role grants'],
      ['reports.institution.read','Read institution reports'],
      ['department.approve','Review department records'],
      ['faculty.records.edit','Edit assigned subject records'],
      ['class.package.submit','Submit assigned class package'],
      ['student.records.read.self','Read own academic records']
    ];
    for (const [c, d] of perms) exec('INSERT OR IGNORE INTO permissions(code,description) VALUES(?,?)', c, d);

    const rp = {
      INSTITUTION_ADMIN: ['academic.configure','accounts.manage'],
      PRINCIPAL: ['reports.institution.read'],
      DEPARTMENT_HEAD: ['department.approve'],
      FACULTY: ['faculty.records.edit'],
      CLASS_TUTOR: ['class.package.submit'],
      STUDENT: ['student.records.read.self']
    };
    for (const [role, codes] of Object.entries(rp)) {
      for (const code of codes) exec('INSERT OR IGNORE INTO role_permissions(role_code,permission_code) VALUES(?,?)', role, code);
    }

    // 4. Accounts & Users
    const accounts = [
      [1,'IET One Administrator','admin','ADMIN-001','INSTITUTION_ADMIN',null],
      [2,'Dr Kavita Rao','principal','EMP-1001','PRINCIPAL',null],
      [3,'Dr Anand Nair','hod','EMP-1002','DEPARTMENT_HEAD',1],
      [4,'Arjun Menon','faculty','EMP-1003','FACULTY',1],
      [5,'Meera Iyer','tutor','EMP-1004','CLASS_TUTOR',1],
      [6,'Asha Menon','IET26CSE001','IET26CSE001','STUDENT',null],
      [7,'Rohan Das','IET26CSE002','IET26CSE002','STUDENT',null],
      [8,'Dr Thomas Mathew','hod_gen','EMP-2001','DEPARTMENT_HEAD',2],
      [9,'Dr Sarah Varma','faculty_gen','EMP-2002','FACULTY',2],
      [10,'Priya Sharma','faculty_cs2','EMP-1005','FACULTY',1],
      [11,'Vivek Nair','IET24CSE001','IET24CSE001','STUDENT',null]
    ];
    const passwords = {
      admin: 'IEToneAdmin!26',
      principal: 'IETonePrincipal!26',
      hod: 'IEToneHod!26',
      faculty: 'IEToneFaculty!26',
      tutor: 'IEToneTutor!26',
      IET26CSE001: 'IEToneStudent!26',
      IET26CSE002: 'IEToneStudent2!26',
      hod_gen: 'IEToneHodGen!26',
      faculty_gen: 'IEToneFacultyGen!26',
      faculty_cs2: 'IEToneFacultyCs2!26',
      IET24CSE001: 'IEToneStudent3!26'
    };

    for (const [id, name, login, identifier, role, deptId] of accounts) {
      exec('INSERT OR REPLACE INTO users(id,institution_id,display_name,password_hash,status) VALUES(?,1,?,?,\'ACTIVE\')', id, name, passwordHash(passwords[login]));
      if (role === 'STUDENT') {
        exec('INSERT OR REPLACE INTO user_identifiers(institution_id,user_id,kind,value_normalized) VALUES(1,?,?,?)', id, 'REGISTER_NO', identifier.toLowerCase());
      } else {
        exec('INSERT OR REPLACE INTO user_identifiers(institution_id,user_id,kind,value_normalized) VALUES(1,?,?,?)', id, 'USERNAME', login.toLowerCase());
        if (role === 'INSTITUTION_ADMIN') {
          const email = 'admin@ietone.local';
          const encEmail = encryptField(email);
          const blindEmail = hashLookup(email);
          exec('INSERT OR REPLACE INTO user_identifiers(institution_id,user_id,kind,value_normalized,blind_hash) VALUES(1,?,?,?,?)', id, 'EMAIL', encEmail, blindEmail);
          exec('UPDATE users SET email_encrypted=?, email_hash=? WHERE id=?', encEmail, blindEmail, id);
        } else {
          exec('INSERT OR REPLACE INTO user_identifiers(institution_id,user_id,kind,value_normalized) VALUES(1,?,?,?)', id, 'EMPLOYEE_NO', identifier.toLowerCase());
          const email = `${login.toLowerCase()}@ietcalicut.edu`;
          const encEmail = encryptField(email);
          const blindEmail = hashLookup(email);
          exec('INSERT OR REPLACE INTO user_identifiers(institution_id,user_id,kind,value_normalized,blind_hash) VALUES(1,?,?,?,?)', id, 'EMAIL', encEmail, blindEmail);
          exec('UPDATE users SET email_encrypted=?, email_hash=? WHERE id=?', encEmail, blindEmail, id);
        }
      }
      exec('INSERT OR REPLACE INTO user_roles(institution_id,user_id,role_code,department_id) VALUES(1,?,?,?)', id, role, deptId);
      if (role === 'DEPARTMENT_HEAD' && deptId) {
        exec('UPDATE departments SET hod_user_id=? WHERE id=?', id, deptId);
      }
    }

    exec(`INSERT OR REPLACE INTO staff_profiles(id,institution_id,user_id,employee_no,legal_name,designation,status) VALUES
      (1,1,2,'EMP-1001','Dr Kavita Rao','Principal & Professor','ACTIVE'),
      (2,1,3,'EMP-1002','Dr Anand Nair','Professor & Head','ACTIVE'),
      (3,1,4,'EMP-1003','Arjun Menon','Assistant Professor','ACTIVE'),
      (4,1,5,'EMP-1004','Meera Iyer','Assistant Professor','ACTIVE'),
      (5,1,8,'EMP-2001','Dr Thomas Mathew','Professor & Head','ACTIVE'),
      (6,1,9,'EMP-2002','Dr Sarah Varma','Associate Professor','ACTIVE'),
      (7,1,10,'EMP-1005','Priya Sharma','Assistant Professor','ACTIVE')`);

    exec(`INSERT OR REPLACE INTO student_profiles(id,institution_id,user_id,register_number,legal_name,status) VALUES
      (1,1,6,'IET26CSE001','Asha Menon','ACTIVE'),
      (2,1,7,'IET26CSE002','Rohan Das','ACTIVE'),
      (3,1,11,'IET24CSE001','Vivek Nair','ACTIVE')`);

    // 5. Active Principal Appointment
    exec(`INSERT OR REPLACE INTO principal_appointments(id,institution_id,user_id,staff_id,appointed_by_user_id,appointed_at,relieved_at,status,notes)
      VALUES(1,1,2,1,1,'2025-06-01 09:00:00',NULL,'ACTIVE',?)`, encryptField('Appointed by Calicut University Syndicate'));

    // 6. Programs and Academic Years
    exec("INSERT OR REPLACE INTO programs(id,institution_id,department_id,code,name,credential,duration_semesters) VALUES" +
      "(1,1,1,'BTECH-CSE','Bachelor of Technology - Computer Science','B.Tech',8)," +
      "(2,1,3,'BTECH-ECE','Bachelor of Technology - Electronics & Communication','B.Tech',8)," +
      "(3,1,4,'BTECH-EIE','Bachelor of Technology - Electronics & Instrumentation','B.Tech',8)," +
      "(4,1,5,'BTECH-EEE','Bachelor of Technology - Electrical & Electronics','B.Tech',8)," +
      "(5,1,6,'BTECH-MECH','Bachelor of Technology - Mechanical Engineering','B.Tech',8)," +
      "(6,1,7,'BTECH-PRINT','Bachelor of Technology - Printing Technology','B.Tech',8)");
    exec("INSERT OR REPLACE INTO academic_years(id,institution_id,code,starts_on,ends_on) VALUES(1,1,'2026-27','2026-06-01','2027-05-31'),(2,1,'2025-26','2025-06-01','2026-05-31')");

    // 7. Legacy Scheme tables for compatibility
    for (let p = 1; p <= 6; p++) {
      const sCode = p === 1 ? 'REG-2026' : `REG-2026-${p}`;
      const sName = p === 1 ? 'Regular 2026 Scheme' : `Regular 2026 Scheme P${p}`;
      exec('INSERT OR REPLACE INTO schemes(id,institution_id,program_id,code,name) VALUES(?,1,?,?,?)', p, p, sCode, sName);
      exec('INSERT OR REPLACE INTO scheme_versions(id,institution_id,scheme_id,version_code,status,published_at) VALUES(?,1,?,?,\'PUBLISHED\',CURRENT_TIMESTAMP)', p, p, '1.0');
      for (let s = 1; s <= 8; s++) {
        const semId = (p - 1) * 8 + s;
        exec('INSERT OR REPLACE INTO semesters(id,institution_id,scheme_version_id,semester_no,year_level,name) VALUES(?,1,?,?,?,?)', semId, p, s, Math.ceil(s / 2), `Semester ${s}`);
      }
    }

    // 8. MASTER SCHEME (Step 1 Master Configuration)
    // 2024 Scheme (8 semesters, 6 yrs max, 173 credits, 100/75 activity points, 1 activity credit)
    exec(`INSERT OR REPLACE INTO academic_schemes(id,institution_id,code,name,total_semesters,max_duration_years,total_credits,activity_points_regular,activity_points_lateral,activity_credits,status)
      VALUES(1,1,'2024','2024 Scheme',8,6,173,100,75,1,'ACTIVE')`);

    // 9. Master Subjects Catalog (with category, L-T-P-C, marks, and syllabus)
    // Legacy compatibility subjects
    const mathMod = [
      { title: 'Linear Algebra & Matrices', content: 'Matrix rank, system of linear equations, eigenvalues, eigenvectors, Cayley-Hamilton theorem.' },
      { title: 'Differential Calculus', content: 'Taylor series, partial differentiation, maxima and minima for two variables, Lagrange multipliers.' },
      { title: 'Multiple Integrals', content: 'Double integrals, change of order, polar coordinates, triple integrals, volume computation.' },
      { title: 'Vector Calculus', content: 'Gradient, directional derivative, divergence, curl, line integrals, Green, Stokes and Gauss theorems.' },
      { title: 'First Order ODEs', content: 'Exact equations, linear equations, Bernoullis equation, orthogonal trajectories and models.' }
    ];
    const chemMod = [
      { title: 'Electrochemistry & Corrosion', content: 'Nernst equation, electrochemical series, dry and wet corrosion, cathodic protection.' },
      { title: 'Spectroscopic Techniques', content: 'UV-Visible spectroscopy, Beers law, IR spectroscopy, selection rules and identification.' },
      { title: 'Polymer Chemistry & Nanomaterials', content: 'Classification, functionality, conducting polymers, synthesis and properties of nanomaterials.' },
      { title: 'Energy Systems & Storage', content: 'Lead-acid storage batteries, lithium-ion cells, fuel cells, supercapacitors.' },
      { title: 'Water Technology', content: 'Hardness determination, EDTA method, reverse osmosis, municipal water purification.' }
    ];
    const physMod = [
      { title: 'Wave Optics & Lasers', content: 'Interference in thin films, diffraction gratings, laser principles, ruby and He-Ne lasers.' },
      { title: 'Quantum Mechanics', content: 'Wave-particle duality, de Broglie hypothesis, Schrodinger time-independent equation, infinite well.' },
      { title: 'Electromagnetism', content: 'Maxwells equations in differential and integral form, electromagnetic wave propagation in vacuum.' },
      { title: 'Semiconductor Physics', content: 'Intrinsic and extrinsic semiconductors, carrier concentrations, Fermi level, hall effect.' },
      { title: 'Superconductivity & Ultrasonics', content: 'Meissner effect, Type I/II superconductors, piezoelectric production and ultrasonic applications.' }
    ];
    const graphMod = [
      { title: 'Principles of Projection', content: 'First angle vs third angle projection, orthographic projections of points and straight lines.' },
      { title: 'Projection of Regular Solids', content: 'Prisms, pyramids, cylinders and cones with axes inclined to one reference plane.' },
      { title: 'Sections of Solids', content: 'True shape of sections, cutting planes inclined to HP and VP.' },
      { title: 'Development of Surfaces', content: 'Parallel line and radial line development methods for engineering fabrications.' },
      { title: 'Isometric Projection', content: 'Isometric scale, isometric views of simple and composite geometrical solids.' }
    ];
    const civilMechMod = [
      { title: 'General Civil Engineering', content: 'Role of civil engineers, materials of construction, foundation types, survey basics.' },
      { title: 'Building Components & Services', content: 'Superstructure, masonry, roofs, floors, plumbing, electrical layout, green building principles.' },
      { title: 'Thermodynamics & IC Engines', content: 'Laws of thermodynamics, Carnot cycle, working principles of 2-stroke and 4-stroke petrol and diesel engines.' },
      { title: 'Pumps, Turbines & Refrigeration', content: 'Centrifugal and reciprocating pumps, Pelton and Francis turbines, vapor compression refrigeration.' },
      { title: 'Manufacturing & Power Transmission', content: 'Casting, welding, belt and gear drives, modern manufacturing and CNC machines.' }
    ];
    const dmsMod = [
      { title: 'Set Theory & Mathematical Logic', content: 'Propositional logic, truth tables, normal forms, predicate calculus, mathematical induction.' },
      { title: 'Relations & Functions', content: 'Equivalence relations, partial orderings, Hasse diagrams, lattices, bijective functions, pigeonhole principle.' },
      { title: 'Algebraic Structures', content: 'Semigroups, monoids, groups, subgroups, Lagrange theorem, cosets, rings and fields.' },
      { title: 'Graph Theory Foundations', content: 'Paths, cycles, Eulerian and Hamiltonian graphs, planar graphs, trees, minimal spanning trees.' },
      { title: 'Combinatorics & Recurrence', content: 'Permutations, combinations, generating functions, solving linear recurrence relations.' }
    ];
    const dsaMod = [
      { title: 'Linear Data Structures', content: 'Abstract data types, dynamic arrays, singly and doubly linked lists, stack operations and applications.' },
      { title: 'Queues & Trees', content: 'Circular queues, priority queues, binary trees, traversals, binary search trees insertion and deletion.' },
      { title: 'Balanced Search Trees', content: 'AVL tree rotations, red-black tree properties, B-Trees and B+ trees for storage systems.' },
      { title: 'Hashing & Heaps', content: 'Hash tables, collision resolution techniques, min/max heap construction, heap sort.' },
      { title: 'Graph Algorithms & Complexity', content: 'BFS, DFS, Dijkstra shortest path, Prim and Kruskal MST, asymptotic notations O, Omega, Theta.' }
    ];

    const workshopExp = [
      'Carpentry: T-Lap joint and dovetail joint fabrication',
      'Fitting: Square filing and V-groove fitting',
      'Sheet Metal: Tray and funnel development and soldering',
      'Smithy: Round to hexagonal bar forging',
      'Foundry: Preparation of green sand mould for flange',
      'Welding: Lap joint and butt joint using electric arc welding',
      'Plumbing: Connecting pipes with union, elbow, tee and valves',
      'Electrical Wiring: Staircase wiring and godown wiring',
      'Electronics: Soldering components on PCB and continuity test',
      'Demonstration of CNC lathe machining operations'
    ];

    const dsaExp = [
      'Array operations: insertion, deletion, and linear search',
      'Implementation of singly linked list with reversal',
      'Doubly linked list with ordered insertion',
      'Stack implementation using array and linked list',
      'Infix to postfix conversion and postfix evaluation',
      'Circular queue implementation with overflow/underflow checks',
      'Binary Search Tree construction, search and traversals',
      'Heap sort implementation using max-heapify',
      'Graph representation using adjacency matrix and list',
      'Breadth First Search (BFS) traversal of graph',
      'Depth First Search (DFS) traversal of graph',
      'Dijkstra algorithm for single-source shortest paths'
    ];

    // Subjects in master catalog:
    // id 1: CSE101 (Programming Fundamentals) - owning dept 1
    exec(`INSERT OR REPLACE INTO subjects(id,institution_id,owning_department_id,code,title,credits,status,category,lecture_hours,tutorial_hours,practical_hours,internal_max_marks,end_sem_max_marks,syllabus_kind,syllabus_json)
      VALUES(1,1,1,'CSE101','Programming Fundamentals',4,'ACTIVE','ESC',3,1,0,50,100,'THEORY',?)`,
      theorySyllabus([
        { title: 'Problem Solving & C Basics', content: 'Algorithms, flowcharts, compilation, data types, operators and expressions.' },
        { title: 'Control Flow Structures', content: 'Branching if-else, switch, looping while, for, do-while, break and continue.' },
        { title: 'Arrays & Strings', content: 'One-dimensional and multidimensional arrays, string manipulation functions.' },
        { title: 'Functions & Pointers', content: 'Parameter passing, recursion, pointer arithmetic, dynamic memory allocation.' },
        { title: 'Structures & File I/O', content: 'User-defined structures, unions, file opening, reading, writing, closing.' }
      ]));

    // id 2: GEN101 (Engineering Communication) - owning dept 2 (EN)
    exec(`INSERT OR REPLACE INTO subjects(id,institution_id,owning_department_id,code,title,credits,status,category,lecture_hours,tutorial_hours,practical_hours,internal_max_marks,end_sem_max_marks,syllabus_kind,syllabus_json)
      VALUES(2,1,2,'GEN101','Engineering Communication',2,'ACTIVE','HSMC',2,0,0,50,100,'THEORY',?)`,
      theorySyllabus([
        { title: 'Communication Principles', content: 'Process of communication, barriers, verbal and non-verbal communication.' },
        { title: 'Technical Writing', content: 'Formal letters, email etiquette, technical reports, resume preparation.' },
        { title: 'Oral Presentations', content: 'Structure, visual aids, body language, handling Q&A sessions.' },
        { title: 'Group Discussions & Interviews', content: 'Dynamics of group discussion, leadership skills, interview techniques.' },
        { title: 'Professional Ethics & Etiquette', content: 'Workplace conduct, cross-cultural communication, digital presence.' }
      ]));

    // id 10-15: Shared EN S1 Subjects (Owning Dept = General Dept EN, id 2)
    exec(`INSERT OR REPLACE INTO subjects(id,institution_id,owning_department_id,code,title,credits,status,category,lecture_hours,tutorial_hours,practical_hours,internal_max_marks,end_sem_max_marks,syllabus_kind,syllabus_json) VALUES
      (10,1,2,'EN24 101','Engineering Mathematics I',4,'ACTIVE','BSC',3,1,0,50,100,'THEORY',?),
      (11,1,2,'EN24 102','Engineering Chemistry',3,'ACTIVE','BSC',3,0,0,50,100,'THEORY',?),
      (12,1,2,'EN24 103','Engineering Physics',3,'ACTIVE','BSC',3,0,0,50,100,'THEORY',?),
      (13,1,2,'EN24 104','Engineering Graphics',3,'ACTIVE','ESC',2,0,2,50,100,'THEORY',?),
      (14,1,2,'EN24 105','Basics of Civil & Mechanical Engineering',4,'ACTIVE','ESC',4,0,0,50,100,'THEORY',?),
      (15,1,2,'EN24 106','General Engineering Workshop',1,'ACTIVE','LAB',0,0,3,50,100,'LAB',?)`,
      theorySyllabus(mathMod),
      theorySyllabus(chemMod),
      theorySyllabus(physMod),
      theorySyllabus(graphMod),
      theorySyllabus(civilMechMod),
      labSyllabus(workshopExp)
    );

    // id 20-22: Sample CS S3 Subjects (Owning Dept = CS, id 1)
    exec(`INSERT OR REPLACE INTO subjects(id,institution_id,owning_department_id,code,title,credits,status,category,lecture_hours,tutorial_hours,practical_hours,internal_max_marks,end_sem_max_marks,syllabus_kind,syllabus_json) VALUES
      (20,1,1,'CS24 301','Discrete Mathematical Structures',4,'ACTIVE','BSC',3,1,0,50,100,'THEORY',?),
      (21,1,1,'CS24 302','Data Structures & Algorithms',4,'ACTIVE','PCC',3,1,0,50,100,'THEORY',?),
      (22,1,1,'CS24 303','Data Structures Laboratory',2,'ACTIVE','LAB',0,0,3,50,100,'LAB',?)`,
      theorySyllabus(dmsMod),
      theorySyllabus(dsaMod),
      labSyllabus(dsaExp)
    );

    // id 30-35: S6 Elective PEC I Options (A)–(F) (Owning Dept = CS, id 1)
    exec(`INSERT OR REPLACE INTO subjects(id,institution_id,owning_department_id,code,title,credits,status,category,lecture_hours,tutorial_hours,practical_hours,internal_max_marks,end_sem_max_marks,syllabus_kind,syllabus_json) VALUES
      (30,1,1,'CS24 601','Machine Learning',3,'ACTIVE','PEC',3,0,0,50,100,'THEORY',?),
      (31,1,1,'CS24 602','Cloud Computing Architecture',3,'ACTIVE','PEC',3,0,0,50,100,'THEORY',?),
      (32,1,1,'CS24 603','Computer Graphics & Animation',3,'ACTIVE','PEC',3,0,0,50,100,'THEORY',?),
      (33,1,1,'CS24 604','Mobile Application Development',3,'ACTIVE','PEC',3,0,0,50,100,'THEORY',?),
      (34,1,1,'CS24 605','Cryptography & Network Security',3,'ACTIVE','PEC',3,0,0,50,100,'THEORY',?),
      (35,1,1,'CS24 606','Blockchain Technologies',3,'ACTIVE','PEC',3,0,0,50,100,'THEORY',?)`,
      theorySyllabus([
        { title: 'Supervised Learning', content: 'Linear regression, logistic regression, decision trees, naive Bayes classifier.' },
        { title: 'Neural Networks & Deep Learning', content: 'Perceptrons, backpropagation, CNNs, activation functions and regularization.' },
        { title: 'Unsupervised Learning', content: 'K-means clustering, hierarchical clustering, PCA dimensionality reduction.' },
        { title: 'Ensemble Learning', content: 'Bagging, boosting, random forests, AdaBoost, XGBoost.' },
        { title: 'Model Evaluation & Ethics', content: 'Confusion matrix, ROC-AUC, cross-validation, bias-variance tradeoff and AI ethics.' }
      ]),
      theorySyllabus([
        { title: 'Cloud Models & Virtualization', content: 'IaaS, PaaS, SaaS, hypervisors, containerization with Docker.' },
        { title: 'Cloud Storage & Networking', content: 'Object storage, block storage, VPC, software defined networking.' },
        { title: 'Serverless Computing', content: 'FaaS principles, microservices architecture, API gateways.' },
        { title: 'Cloud Security & Compliance', content: 'IAM, shared responsibility model, encryption at rest and in transit.' },
        { title: 'DevOps & Orchestration', content: 'CI/CD pipelines, Kubernetes cluster architecture, infrastructure as code.' }
      ]),
      theorySyllabus([
        { title: 'Raster Graphics & Algorithms', content: 'Bresenham line and circle drawing, polygon fill algorithms.' },
        { title: '2D Transformations & Clipping', content: 'Translation, rotation, scaling, Cohen-Sutherland line clipping.' },
        { title: '3D Viewing & Projections', content: 'Perspective and parallel projections, camera models.' },
        { title: 'Illumination & Shading', content: 'Phong illumination model, Gouraud and Phong shading.' },
        { title: 'Computer Animation Principles', content: 'Keyframing, morphing, kinematics, animation production pipeline.' }
      ]),
      theorySyllabus([
        { title: 'Mobile Platforms & UI', content: 'Android/iOS architecture, lifecycle, layouts and material design.' },
        { title: 'Data Persistence & Storage', content: 'SQLite databases, room persistence library, shared preferences.' },
        { title: 'Networking & Background Tasks', content: 'REST API consumption, coroutines, background workers and notifications.' },
        { title: 'Hardware Integration', content: 'Camera, GPS, accelerometer sensor access, permission management.' },
        { title: 'Publishing & Security', content: 'App signing, performance optimization, publishing to app stores.' }
      ]),
      theorySyllabus([
        { title: 'Classical Ciphers & Number Theory', content: 'Substitution, transposition, modular arithmetic, Euclid algorithm.' },
        { title: 'Symmetric Cryptography', content: 'DES, AES encryption, block cipher modes of operation.' },
        { title: 'Asymmetric Cryptography', content: 'RSA cryptosystem, Diffie-Hellman key exchange, elliptic curve cryptography.' },
        { title: 'Integrity & Authentication', content: 'SHA-256, HMAC, digital signatures, X.509 public key certificates.' },
        { title: 'Network Security Protocols', content: 'TLS/SSL, IPsec, firewalls, intrusion detection and prevention systems.' }
      ]),
      theorySyllabus([
        { title: 'Distributed Systems & Ledger', content: 'Decentralization, peer-to-peer networks, hash chains, distributed consensus.' },
        { title: 'Consensus Mechanisms', content: 'Proof of Work, Proof of Stake, Byzantine fault tolerance.' },
        { title: 'Bitcoin & Cryptocurrencies', content: 'UTXO model, transactions, mining difficulty, wallet types.' },
        { title: 'Smart Contracts & Ethereum', content: 'EVM, Solidity programming, gas mechanisms, decentralized applications.' },
        { title: 'Enterprise Blockchains', content: 'Hyperledger Fabric, permissioned chains, privacy and scalability solutions.' }
      ])
    );

    // id 40-43: Minor Basket Subjects (Basket A)
    exec(`INSERT OR REPLACE INTO subjects(id,institution_id,owning_department_id,code,title,credits,status,category,lecture_hours,tutorial_hours,practical_hours,internal_max_marks,end_sem_max_marks,syllabus_kind,syllabus_json) VALUES
      (40,1,1,'CS24 M401','Object Oriented Programming with Java',4,'ACTIVE','PCC',3,1,0,50,100,'THEORY',?),
      (41,1,1,'CS24 M501','Database Management Systems',4,'ACTIVE','PCC',3,1,0,50,100,'THEORY',?),
      (42,1,1,'CS24 M601','Artificial Intelligence & Knowledge Systems',4,'ACTIVE','PCC',3,1,0,50,100,'THEORY',?),
      (43,1,1,'CS24 M701','Minor Project in Software Systems',4,'ACTIVE','PROJ',0,0,6,100,0,'THEORY',?)`,
      theorySyllabus([
        { title: 'Java Basics & OOP Principles', content: 'Encapsulation, classes, objects, constructors, method overloading.' },
        { title: 'Inheritance & Polymorphism', content: 'Super keyword, abstract classes, interfaces, method overriding.' },
        { title: 'Exception Handling & Packages', content: 'Try-catch-finally, custom exceptions, package creation and access specifiers.' },
        { title: 'Collections & Generics', content: 'ArrayList, HashMap, iterators, generic classes and methods.' },
        { title: 'Multithreading & I/O Streams', content: 'Thread lifecycle, synchronization, file reading and writing streams.' }
      ]),
      theorySyllabus([
        { title: 'Database Concepts & ER Modeling', content: 'Relational model, entities, attributes, relationships, ER to relational mapping.' },
        { title: 'SQL & Relational Algebra', content: 'DDL, DML, joins, subqueries, relational algebra operations.' },
        { title: 'Normalization', content: 'Functional dependencies, 1NF, 2NF, 3NF, BCNF decomposition.' },
        { title: 'Transaction Management', content: 'ACID properties, serializability, two-phase locking, deadlock handling.' },
        { title: 'Storage & Indexing', content: 'B-tree indexes, hashing, query evaluation basics.' }
      ]),
      theorySyllabus([
        { title: 'AI Foundations & Search', content: 'Intelligent agents, uninformed and informed search, A* algorithm.' },
        { title: 'Knowledge Representation', content: 'Propositional and first-order logic, resolution, ontological engineering.' },
        { title: 'Probabilistic Reasoning', content: 'Uncertainty handling, Bayesian networks, exact and approximate inference.' },
        { title: 'Planning & Decision Making', content: 'Classical planning, state-space search, Markov decision processes.' },
        { title: 'Natural Language & Expert Systems', content: 'NLP pipeline, rule-based expert systems, inference engines.' }
      ]),
      JSON.stringify([
        { module_no: 1, title: 'Problem Formulation', content: 'Literature survey, feasibility analysis, software requirements specification (SRS).' },
        { module_no: 2, title: 'Architectural Design', content: 'UML diagrams, database schema design, system block diagrams.' },
        { module_no: 3, title: 'Implementation', content: 'Modular code development, test cases, integration.' },
        { module_no: 4, title: 'Verification & Deployment', content: 'Functional testing, performance benchmarking, local deployment.' },
        { module_no: 5, title: 'Project Report & Viva', content: 'Comprehensive documentation, demonstration and technical viva voce.' }
      ])
    );

    // 10. CURRICULUM MAPPINGS (scheme_curriculum)
    // Link shared S1 subjects across CS (dept 1), EC (dept 3), ME (dept 6)
    for (const deptId of [1, 3, 6]) {
      for (const subId of [10, 11, 12, 13, 14, 15]) {
        exec('INSERT OR REPLACE INTO scheme_curriculum(institution_id,scheme_id,department_id,semester_no,subject_id,sort_order) VALUES(1,1,?,?,?,0)',
          deptId, 1, subId);
      }
    }

    // Link CS S3 subjects
    for (const subId of [20, 21, 22]) {
      exec('INSERT OR REPLACE INTO scheme_curriculum(institution_id,scheme_id,department_id,semester_no,subject_id,sort_order) VALUES(1,1,1,3,?,0)', subId);
    }

    // 11. ELECTIVES (S6 PEC I Slot with (A)–(F) Options)
    exec(`INSERT OR REPLACE INTO elective_slots(id,institution_id,scheme_id,department_id,semester_no,slot_code,title,category,lecture_hours,tutorial_hours,practical_hours,credits,internal_max_marks,end_sem_max_marks)
      VALUES(1,1,1,1,6,'PEC I','Professional Elective I','PEC',3,0,0,3,50,100)`);

    const optLetters = ['A','B','C','D','E','F'];
    const optSubIds = [30, 31, 32, 33, 34, 35];
    for (let i = 0; i < optLetters.length; i++) {
      exec(`INSERT OR REPLACE INTO elective_slot_options(id,institution_id,elective_slot_id,option_letter,subject_id)
        VALUES(?,1,1,?,?)`, i + 1, optLetters[i], optSubIds[i]);
    }

    // 12. UNIFIED DYNAMIC MINOR TRACK (Default sample track in unified schema)
    exec(`INSERT OR REPLACE INTO minor_tracks(id,offering_department_id,scheme_id,track_code,title,start_semester,end_semester,weekly_max_hours,is_active,created_by_user_id)
      VALUES(1,1,1,'MINOR-CS-SYS','Systems & Intelligence',4,7,3,1,1)`);

    const minorSeedSubjects = [
      [1, 4, 40, 'CS24 M401', 'Object Oriented Programming with Java', 'theory', 4],
      [2, 5, 41, 'CS24 M501', 'Database Management Systems', 'theory', 4],
      [3, 6, 42, 'CS24 M601', 'Artificial Intelligence & Knowledge Systems', 'theory', 4],
      [4, 7, 43, 'CS24 M701', 'Minor Project in Software Systems', 'project', 4]
    ];
    for (const [id, sem, catalogId, code, title, stype, credits] of minorSeedSubjects) {
      exec(`INSERT OR REPLACE INTO minor_subjects(id,track_id,semester,catalog_subject_id,subject_code,title,subject_type,credits,faculty_id)
        VALUES(?,1,?,?,?,?,?,?,NULL)`, id, sem, catalogId, code, title, stype, credits);
    }

    // 13. Legacy Scheme subjects & Assessment components for existing tests
    exec('INSERT OR REPLACE INTO scheme_subjects(id,institution_id,semester_id,subject_id,is_required) VALUES(1,1,1,1,1),(2,1,1,2,1),(3,1,3,21,1),(4,1,2,10,1),(5,1,6,30,1)');
    exec('INSERT OR REPLACE INTO eligible_departments(scheme_subject_id,department_id,institution_id) VALUES(1,1,1),(1,2,1),(2,1,1),(2,2,1),(3,1,1),(4,1,1),(4,2,1),(5,1,1)');
    exec("INSERT OR REPLACE INTO assessment_components(id,institution_id,scheme_subject_id,code,kind,name,max_score,weight,sort_order) VALUES(1,1,1,'ASSIGN-1','ASSIGNMENT','Assignment 1',20,0.2,1),(2,1,1,'SERIES-1','SERIES_EXAM','Series Examination 1',40,0.4,2),(3,1,1,'SERIES-2','SERIES_EXAM','Series Examination 2',40,0.4,3),(4,1,2,'GEN-ASSIGN','ASSIGNMENT','Communication Assignment',20,1,1),(5,1,3,'DSA-EXAM','SERIES_EXAM','DSA Series 1',50,0.5,1),(6,1,4,'MATH-ASSIGN','ASSIGNMENT','Math Assignment',25,0.5,1)");

    exec("INSERT OR REPLACE INTO admission_categories(id,institution_id,code,name) VALUES(1,1,'REGULAR','Regular Admission'),(2,1,'LATERAL','Lateral Entry')");
    exec("INSERT OR REPLACE INTO intakes(id,institution_id,program_id,scheme_version_id,category_id,academic_year_id,code,admission_open) VALUES(1,1,1,1,1,1,'BTECH-CSE-2026',1),(2,1,1,1,2,1,'BTECH-CSE-2026-LET',0)");
    exec("INSERT OR REPLACE INTO student_program_enrollments(id,institution_id,student_id,intake_id,program_id,scheme_version_id,admitted_on) VALUES(1,1,1,1,1,1,'2026-06-01'),(2,1,2,2,1,1,'2026-06-01'),(3,1,3,1,1,1,'2024-06-01')");
    exec("INSERT OR REPLACE INTO class_groups(id,institution_id,semester_id,academic_year_id,section_code,display_name,tutor_progression_allowed) VALUES(1,1,1,1,'A','CSE Semester 1 - A',1)");
    for (let i = 2; i <= 8; i++) {
      exec('INSERT OR REPLACE INTO class_groups(id,institution_id,semester_id,academic_year_id,section_code,display_name,tutor_progression_allowed) VALUES(?,1,?,1,?,?,?)', i, i, 'A', `CSE Semester ${i} - A`, 0);
    }

    // Academic Batches (Admin Department-Based First-Year Generation & Lifecycles)
    exec("INSERT OR REPLACE INTO academic_batches(id,institution_id,scheme_id,department_id,admission_academic_year,batch_code,batch_name,section,starting_semester,current_semester,current_class_group_id,start_date,status,created_by) VALUES" +
      "(1,1,1,1,'2026–2027','CS-2026','CS 2026 Batch','A',1,1,1,'2026-06-01','ACTIVE',1)," +
      "(2,1,1,1,'2025–2026','CS-2025','CS 2025 Batch','A',1,3,3,'2025-06-01','ACTIVE',1)," +
      "(3,1,1,3,'2026–2027','EC-2026','EC 2026 Batch','A',1,1,NULL,'2026-06-01','ACTIVE',1)," +
      "(4,1,1,4,'2026–2027','EP-2026','EP 2026 Batch','A',1,1,NULL,'2026-06-01','ACTIVE',1)," +
      "(5,1,1,5,'2026–2027','EE-2026','EE 2026 Batch','A',1,1,NULL,'2026-06-01','ACTIVE',1)," +
      "(6,1,1,6,'2026–2027','ME-2026','ME 2026 Batch','A',1,1,NULL,'2026-06-01','ACTIVE',1)," +
      "(7,1,1,7,'2026–2027','PT-2026','PT 2026 Batch','A',1,1,NULL,'2026-06-01','ACTIVE',1)");

    exec("UPDATE class_groups SET academic_batch_id=1, batch_code='CS-2026', admission_academic_year='2026–2027' WHERE id=1");
    exec("UPDATE class_groups SET academic_batch_id=2, batch_code='CS-2025', admission_academic_year='2025–2026' WHERE id=3");

    exec("INSERT OR REPLACE INTO semester_enrollments(id,institution_id,program_enrollment_id,semester_id,academic_year_id,class_group_id,started_on,status) VALUES(1,1,1,1,1,1,'2026-06-01','ACTIVE'),(2,1,2,1,1,1,'2026-06-01','ACTIVE'),(3,1,3,3,1,3,'2026-06-01','ACTIVE'),(4,1,3,1,1,1,'2024-08-01','COMPLETED'),(5,1,3,2,1,2,'2025-01-05','COMPLETED')");
    exec("INSERT OR REPLACE INTO staff_department_memberships(id,institution_id,staff_id,department_id,starts_on) VALUES(1,1,2,1,'2025-06-01'),(2,1,3,1,'2025-06-01'),(3,1,4,1,'2025-06-01'),(4,1,5,2,'2025-06-01'),(5,1,6,2,'2025-06-01'),(6,1,7,1,'2025-06-01')");
    exec("INSERT OR REPLACE INTO subject_offerings(id,institution_id,class_group_id,semester_id,scheme_subject_id) VALUES(1,1,1,1,1),(2,1,1,1,2),(3,1,3,3,3),(4,1,2,2,4)");

    // Scheme Subject 6: S1 Physics (EN24 103, id 12), Subject Offering 5 (Class 1, Sem 1)
    exec("INSERT OR REPLACE INTO scheme_subjects(id,institution_id,semester_id,subject_id,is_required) VALUES(6,1,1,12,1)");
    exec("INSERT OR REPLACE INTO eligible_departments(scheme_subject_id,department_id,institution_id) VALUES(6,1,1),(6,2,1)");
    exec("INSERT OR REPLACE INTO assessment_components(id,institution_id,scheme_subject_id,code,kind,name,max_score,weight,sort_order) VALUES(7,1,6,'PH-ASSIGN','ASSIGNMENT','Physics Assignment 1',20,0.3,1),(8,1,6,'PH-SERIES-1','SERIES_EXAM','Physics Series 1',40,0.35,2),(9,1,6,'PH-SERIES-2','SERIES_EXAM','Physics Series 2',40,0.35,3)");
    exec("INSERT OR REPLACE INTO subject_offerings(id,institution_id,class_group_id,semester_id,scheme_subject_id) VALUES(5,1,1,1,6)");
    exec("INSERT OR REPLACE INTO faculty_assignments(id,institution_id,subject_offering_id,staff_id,starts_on,assigned_by,is_lead) VALUES(7,1,5,6,'2026-06-01',3,1)");

    // Pre-seeded batches for Offering 5 (PH100 - Final & Locked)
    exec("INSERT OR REPLACE INTO record_batches(id,institution_id,subject_offering_id,class_group_id,record_kind,revision_no,status,created_by_staff_id,submitted_at) VALUES(501,1,5,1,'ATTENDANCE',1,'APPROVED',6,'2026-06-20 10:00:00'),(502,1,5,1,'MARKS',1,'APPROVED',6,'2026-06-20 10:00:00')");
    exec("INSERT OR REPLACE INTO mark_entries(id,institution_id,record_batch_id,class_group_id,semester_enrollment_id,assessment_component_id,score,entered_by) VALUES(501,1,502,1,1,7,18,6),(502,1,502,1,1,8,36,6),(503,1,502,1,1,9,35,6),(504,1,502,1,2,7,16,6),(505,1,502,1,2,8,32,6),(506,1,502,1,2,9,30,6)");

    // Pre-seeded batches for Offering 2 (CY100, General Department EN - Provisional)
    exec("INSERT OR REPLACE INTO record_batches(id,institution_id,subject_offering_id,class_group_id,record_kind,revision_no,status,created_by_staff_id,submitted_at) VALUES(201,1,2,1,'ATTENDANCE',1,'SUBMITTED_TO_TUTOR',6,'2026-06-21 11:00:00'),(202,1,2,1,'MARKS',1,'SUBMITTED_TO_TUTOR',6,'2026-06-21 11:00:00')");
    exec("INSERT OR REPLACE INTO mark_entries(id,institution_id,record_batch_id,class_group_id,semester_enrollment_id,assessment_component_id,score,entered_by) VALUES(201,1,202,1,1,4,17,6),(202,1,202,1,2,4,15,6)");

    // Pre-seeded batches for Offering 3 (CST201, Vivek Nair, S3 - Final & Locked)
    exec("INSERT OR REPLACE INTO record_batches(id,institution_id,subject_offering_id,class_group_id,record_kind,revision_no,status,created_by_staff_id,submitted_at) VALUES(301,1,3,3,'ATTENDANCE',1,'APPROVED',2,'2026-06-22 12:00:00'),(302,1,3,3,'MARKS',1,'APPROVED',2,'2026-06-22 12:00:00')");
    exec("INSERT OR REPLACE INTO mark_entries(id,institution_id,record_batch_id,class_group_id,semester_enrollment_id,assessment_component_id,score,entered_by) VALUES(301,1,302,3,3,5,45,2)");

    // Rich Day-by-Day Attendance Sessions across June 2026 (Batch 501, Offering 5)
    const attDays = [
      ['2026-06-01', 1, 60, 'Course Introduction, Units and Dimensional Analysis', 'PRESENT', 'PRESENT'],
      ['2026-06-02', 2, 60, 'Wave Optics: Interference in Thin Films', 'PRESENT', 'PRESENT'],
      ['2026-06-03', 1, 120, 'Air Wedge Experiment & Diameter Measurement', 'PRESENT', 'PRESENT'],
      ['2026-06-04', 3, 60, 'Diffraction Grating & Resolving Power', 'PRESENT', 'ABSENT'],
      ['2026-06-05', 2, 60, 'Lasers: Spontaneous & Stimulated Emission', 'PRESENT', 'PRESENT'],
      ['2026-06-10', 2, 120, 'Quantum Mechanics: De Broglie Hypothesis', 'ABSENT', 'PRESENT'],
      ['2026-06-11', 1, 60, 'Schrodinger Wave Equation Derivation', 'PRESENT', 'PRESENT'],
      ['2026-06-12', 3, 60, 'Particle in a 1D Box & Boundary Conditions', 'PRESENT', 'PRESENT'],
      ['2026-06-17', 2, 60, 'Electromagnetism: Maxwell Equations', 'PRESENT', 'PRESENT'],
      ['2026-06-18', 1, 60, 'Semiconductors: Intrinsic vs Extrinsic Drift', 'PRESENT', 'PRESENT'],
      ['2026-06-22', 2, 60, 'Superconductivity: Meissner Effect & Critical Field', 'PRESENT', 'PRESENT'],
      ['2026-06-23', 1, 120, 'Ultrasonics: Piezoelectric Generator Methods', 'PRESENT', 'PRESENT'],
      ['2026-06-24', 3, 60, 'Module 5 Summary & Numerical Applications', 'PRESENT', 'PRESENT']
    ];

    let sessId = 500;
    let entryId = 1000;
    for (const [sDate, pNo, dur, topic, s1Status, s2Status] of attDays) {
      sessId++;
      exec("INSERT OR REPLACE INTO attendance_sessions(id,institution_id,record_batch_id,class_group_id,session_date,period_no,duration_minutes,topic_covered,session_status) VALUES(?,1,501,1,?,?,?,?,'HELD')",
        sessId, sDate, pNo, dur, topic);
      entryId++;
      exec("INSERT OR REPLACE INTO attendance_entries(id,institution_id,session_id,class_group_id,semester_enrollment_id,status,updated_by) VALUES(?,1,?,1,1,?,6)",
        entryId, sessId, s1Status);
      entryId++;
      exec("INSERT OR REPLACE INTO attendance_entries(id,institution_id,session_id,class_group_id,semester_enrollment_id,status,updated_by) VALUES(?,1,?,1,2,?,6)",
        entryId, sessId, s2Status);
      entryId++;
      exec("INSERT OR REPLACE INTO attendance_entries(id,institution_id,session_id,class_group_id,semester_enrollment_id,status,updated_by) VALUES(?,1,?,1,4,?,6)",
        entryId, sessId, s1Status);
    }

    // Additional Activity Attendance (NSS Special Camp - Credited by Tutor)
    exec(`INSERT OR REPLACE INTO additional_activity_sessions(id,institution_id,class_group_id,activity_code,activity_name,session_date,duration_minutes,status,created_by_staff_id,approved_by,approved_at)
      VALUES(1,1,1,'NSS_SPECIAL_CAMP','NSS Special Camp - Community Health & Campus Green Drive','2026-06-19',240,'APPROVED',4,3,'2026-06-19 16:00:00')`);
    exec("INSERT OR REPLACE INTO additional_activity_attendance(id,institution_id,activity_session_id,class_group_id,semester_enrollment_id,status,updated_by) VALUES(1,1,1,1,1,'PRESENT',5),(2,1,1,1,2,'PRESENT',5),(3,1,1,1,4,'PRESENT',5)");

    // Student Notifications
    exec(`INSERT OR REPLACE INTO notifications(id,institution_id,recipient_user_id,event_code,title,body,related_id,created_at) VALUES
      (1,1,6,'MARKS_APPROVED','Final Marks Approved','HoD Dr Anand Nair approved and final-locked Engineering Physics records.',502,'2026-06-20 10:30:00'),
      (2,1,6,'ACTIVITY_CREDITED','Activity Attendance Credited','Class Tutor Meera Iyer credited 4.0 hours for NSS Special Camp.',NULL,'2026-06-19 16:30:00'),
      (3,1,6,'SEMESTER_ACTIVE','Academic Semester S1 Active','Welcome to B.Tech Computer Science & Engineering. Current semester S1 is active.',NULL,'2026-06-01 09:00:00'),
      (4,1,11,'MARKS_APPROVED','Final Marks Approved','HoD Dr Anand Nair approved and final-locked Engineering Physics records.',502,'2026-06-20 10:30:00'),
      (5,1,11,'ACTIVITY_CREDITED','Activity Attendance Credited','Class Tutor Meera Iyer credited 4.0 hours for NSS Special Camp.',NULL,'2026-06-19 16:30:00'),
      (6,1,11,'SEMESTER_ACTIVE','Academic Semester S3 Active','Semester S3 is now active.',NULL,'2026-06-01 09:00:00')`);
    // Historical past appointment in CSE: Dr Rajesh Kumar (staff 3 past tenure)
    exec("INSERT OR REPLACE INTO department_head_appointments(id,institution_id,department_id,staff_id,starts_on,ends_on,appointed_by,notes) VALUES(10,1,1,3,'2023-06-01','2025-05-31',2,'Initial tenure completed successfully')");
    // Active HOD appointment in CSE: Dr Anand Nair (staff 2)
    exec("INSERT OR REPLACE INTO department_head_appointments(id,institution_id,department_id,staff_id,starts_on,appointed_by,notes) VALUES(1,1,1,2,'2025-06-01',2,'Reappointed as Head of Computer Science & Engineering')");
    // Active HOD appointment in General Dept (EN): Dr Thomas Mathew (staff 5)
    exec("INSERT OR REPLACE INTO department_head_appointments(id,institution_id,department_id,staff_id,starts_on,appointed_by,notes) VALUES(2,1,2,5,'2025-06-01',2,'Head of General Department appointed by Principal')");
    exec("INSERT OR REPLACE INTO class_tutor_assignments(id,institution_id,class_group_id,staff_id,starts_on,assigned_by) VALUES(1,1,1,4,'2026-06-01',3)");
    exec("UPDATE user_roles SET class_group_id=1 WHERE user_id=5 AND role_code='CLASS_TUTOR'");
    exec("INSERT OR IGNORE INTO user_roles(institution_id,user_id,role_code,department_id) VALUES(1,5,'FACULTY',1)");
    exec("INSERT OR REPLACE INTO faculty_assignments(id,institution_id,subject_offering_id,staff_id,starts_on,assigned_by,is_lead) VALUES(1,1,1,3,'2026-06-01',3,1),(2,1,2,3,'2026-06-01',3,1),(3,1,3,2,'2026-06-01',2,1),(4,1,4,5,'2026-06-01',5,1),(5,1,1,4,'2026-06-01',3,0),(6,1,2,6,'2026-06-01',3,1)");
    exec("INSERT OR REPLACE INTO attendance_policy_versions(id,institution_id,version_code,status,max_daily_instruction_minutes) VALUES(1,1,'2026-DRAFT','DRAFT',360)");
    exec("INSERT OR REPLACE INTO attendance_policy_rules(id,institution_id,policy_version_id,category_code,numerator_weight,denominator_weight) VALUES(1,1,1,'CLASS',1,1),(2,1,1,'UNION_WORK_HOUR',0,0)");

    // 14. Initial Seed Audit Events for Overview & Audit Tabs
    const initialAudits = [
      [1, 'SCHEME_CREATED', 'scheme', 1, 'Initial university curriculum scheme 2024 Scheme configured.'],
      [1, 'DEPARTMENT_CREATED', 'department', 2, 'Protected General Department (code EN) initialized.'],
      [1, 'PRINCIPAL_APPOINTED', 'principal_appointment', 1, 'Dr Kavita Rao appointed as active Principal.'],
      [2, 'HOD_APPOINTED', 'department', 1, 'Dr Anand Nair appointed as Head of Computer Science & Engineering.'],
      [2, 'HOD_APPOINTED', 'department', 2, 'Dr Thomas Mathew appointed as Head of General Department.'],
      [1, 'CURRICULUM_MAPPED', 'scheme_curriculum', 1, 'Shared S1 General subjects linked across CS, EC, and ME branches.'],
      [1, 'ELECTIVE_SLOT_CONFIGURED', 'elective_slot', 1, 'S6 Professional Elective I (PEC I) with options A through F configured.']
    ];
    for (const [actorId, action, entityType, entityId, reason] of initialAudits) {
      exec('INSERT INTO audit_events(institution_id,actor_user_id,action,entity_type,entity_id,reason) VALUES(1,?,?,?,?,?)',
        actorId, action, entityType, entityId, reason);
    }

    db.exec('COMMIT');
    db.exec('PRAGMA foreign_keys = ON;');
  } catch (error) {
    db.exec('ROLLBACK');
    db.exec('PRAGMA foreign_keys = ON;');
    throw error;
  }
}

module.exports = { seed, passwordHash };
