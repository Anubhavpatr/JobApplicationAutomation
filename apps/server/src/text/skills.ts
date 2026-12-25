/** Common skills, used to spot what a job asks for that the resume does not mention. Alternative names follow "=".
 * Words that also appear in standard advert text, such as recruiting and accessibility, are left out. */
const COMMON = `JavaScript=JS,TypeScript,Python,Java,Kotlin,Swift,Rust,C++,C#,Go=Golang,Ruby,PHP,Scala,Elixir,Haskell,SQL,NoSQL,Bash,PowerShell,
React=React.js=ReactJS,React Native,Next.js=NextJS,Vue=Vue.js=VueJS,Angular=AngularJS,Svelte,Node.js=NodeJS=Node,Express.js=ExpressJS,NestJS=Nest.js,Django,Flask,FastAPI,Spring Boot,Ruby on Rails=Rails,Laravel,.NET=dotnet,GraphQL,REST=RESTful=REST API=REST APIs,gRPC,WebSocket=WebSockets,HTML=HTML5,CSS=CSS3,Tailwind=Tailwind CSS=TailwindCSS,
PostgreSQL=Postgres,MySQL,MongoDB,Redis,Elasticsearch,Cassandra,DynamoDB,Snowflake,BigQuery,Redshift,Databricks,Spark=Apache Spark=PySpark,Hadoop,Kafka,RabbitMQ,Airflow,dbt,Flink,
AWS=Amazon Web Services,Azure,Google Cloud=GCP=Google Cloud Platform,Docker,Kubernetes=K8s,Terraform,Ansible,Helm,Jenkins,GitHub Actions,GitLab CI,CI/CD=CICD,Linux,Nginx,Prometheus,Grafana,Datadog,Splunk,OpenTelemetry,Microservices=Microservice,Serverless,Distributed Systems,
Machine Learning,Deep Learning,PyTorch,TensorFlow,scikit-learn=sklearn,Pandas,NumPy,NLP=Natural Language Processing,Computer Vision,LLM=LLMs=Large Language Models,RAG,LangChain,MLOps,Reinforcement Learning,Data Engineering,Data Analysis,Statistics,A/B Testing,
Playwright,Cypress,Selenium,Jest,JUnit,Unit Testing=Unit Tests,Penetration Testing,SOC 2,OAuth,Cryptography,Embedded Systems=Embedded Software,Firmware,Verilog,CUDA,OpenGL,Unity,Unreal Engine,Android,iOS,Flutter,
Figma,Sketch,User Research,Prototyping,Design Systems,Product Management,Roadmapping,Agile,Scrum,Jira,Project Management,Stakeholder Management,
Excel,Tableau,Power BI=PowerBI,Looker,Salesforce,HubSpot,Marketo,SEO,Google Analytics,Content Marketing,Copywriting,Account Management,Lead Generation,Cold Calling,Negotiation,
Financial Modeling=Financial Modelling,Accounting,GAAP,Forecasting,Budgeting,Auditing,Payroll,Customer Success,Technical Writing,SAP,NetSuite,ServiceNow`;

const COMMON_SKILLS = COMMON.split(",").map((entry) => entry.trim().split("="));
const patterns = new Map<string, RegExp>();

/** Short names must match exactly, since "rest", "go" and "node" are also ordinary words. */
export function mentions(text: string, skill: string): boolean {
  let pattern = patterns.get(skill);
  if (!pattern) {
    const name = skill.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "[\\s-]+");
    const notAWord = skill === "Go" ? "(?![- ]+(?:to|live|beyond|above|the|on|for|out|through|ahead|where)\\b)" : "";
    pattern = new RegExp(`(?<![\\p{L}\\p{N}])${name}(?![\\p{L}\\p{N}+#&])${notAWord}`, skill.length <= 5 ? "u" : "iu");
    patterns.set(skill, pattern);
  }
  return pattern.test(text);
}

export interface SkillMatch { matched: string[]; missing: string[] }

/** Compares what the job mentions with the resume's skill list and everything else written in the resume. */
export function matchSkills(resumeSkills: string[], resumeText: string, jobText: string): SkillMatch {
  const matched: string[] = [];
  const missing: string[] = [];
  const covered = new Set<string>();
  for (const names of COMMON_SKILLS) {
    if (!names.some((name) => mentions(jobText, name))) continue;
    names.forEach((name) => covered.add(name.toLowerCase()));
    (names.some((name) => mentions(resumeText, name)) ? matched : missing).push(names[0]);
  }
  for (const skill of resumeSkills) {
    if (skill.trim() && !covered.has(skill.toLowerCase()) && mentions(jobText, skill)) matched.push(skill);
  }
  return { matched, missing };
}

/** The common skills a text names, each by its main name. */
export const skillsIn = (text: string) => COMMON_SKILLS.filter((names) => names.some((name) => mentions(text, name))).map(([name]) => name);
