/** Common skills, used only to spot what a job asks for that the resume does not mention. */
const LIST = `JavaScript,TypeScript,Python,Java,Kotlin,Swift,Rust,C++,C#,Ruby,PHP,Scala,Elixir,Haskell,SQL,NoSQL,Bash,PowerShell,
React,React Native,Next.js,Vue,Angular,Svelte,Node.js,Express,NestJS,Django,Flask,FastAPI,Spring Boot,Ruby on Rails,Laravel,.NET,GraphQL,REST,gRPC,WebSocket,HTML,CSS,Tailwind,
PostgreSQL,MySQL,MongoDB,Redis,Elasticsearch,Cassandra,DynamoDB,Snowflake,BigQuery,Redshift,Databricks,Spark,Hadoop,Kafka,RabbitMQ,Airflow,dbt,Flink,
AWS,Azure,GCP,Google Cloud,Docker,Kubernetes,Terraform,Ansible,Helm,Jenkins,GitHub Actions,GitLab CI,CI/CD,Linux,Nginx,Prometheus,Grafana,Datadog,Splunk,OpenTelemetry,Microservices,Serverless,Distributed Systems,
Machine Learning,Deep Learning,PyTorch,TensorFlow,scikit-learn,Pandas,NumPy,NLP,Computer Vision,LLM,RAG,LangChain,MLOps,Reinforcement Learning,Data Engineering,Data Analysis,Statistics,A/B Testing,
Playwright,Cypress,Selenium,Jest,JUnit,Unit Testing,Penetration Testing,SOC 2,OAuth,Cryptography,Embedded,Firmware,Verilog,CUDA,OpenGL,Unity,Unreal Engine,Android,iOS,Flutter,
Figma,Sketch,User Research,Prototyping,Design Systems,Accessibility,Product Management,Roadmapping,Agile,Scrum,Jira,Project Management,Stakeholder Management,
Excel,Tableau,Power BI,Looker,Salesforce,HubSpot,Marketo,SEO,Google Analytics,Content Marketing,Copywriting,Account Management,Lead Generation,Cold Calling,Negotiation,
Financial Modeling,Accounting,GAAP,Forecasting,Budgeting,Auditing,Recruiting,Payroll,Customer Success,Technical Writing,SAP,NetSuite,Workday,ServiceNow`;
export const COMMON_SKILLS = LIST.split(",").map((s) => s.trim()).filter(Boolean);

const cache = new Map<string, RegExp>();
export function mentions(text: string, skill: string) {
  let re = cache.get(skill);
  if (!re) {
    const body = skill.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "[\\s-]+");
    re = new RegExp(`(?<![A-Za-z0-9])${body}(?![A-Za-z0-9+#])`, skill.length <= 4 ? "" : "i"); // "REST", "SAP": exact case
    cache.set(skill, re);
  }
  return re.test(text);
}
