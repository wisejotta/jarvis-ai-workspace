import { z } from 'zod';
const repositorySchema=z.object({full_name:z.string(),html_url:z.string(),default_branch:z.string(),language:z.string().nullable(),pushed_at:z.string(),private:z.boolean(),open_issues_count:z.number()});
const treeSchema=z.object({sha:z.string(),truncated:z.boolean(),tree:z.array(z.object({path:z.string(),type:z.string()}))});
async function github(path:string){
 const key=process.env['LOVABLE_API_KEY'];const connection=process.env['GITHUB_API_KEY'];if(!key||!connection)throw new Error('GitHub connection is not configured.');
 const response=await fetch(`https://connector-gateway.lovable.dev/github/${path}`,{headers:{Authorization:`Bearer ${key}`,'X-Connection-Api-Key':connection,Accept:'application/vnd.github+json'}});
 if(!response.ok){const body=await response.text();console.error(`GitHub failed [${response.status}]: ${body}`);throw new Error(`GitHub could not be read (${response.status}). Check the GitHub connection.`);}return response.json();
}
export async function readRepository(){
 const repo=repositorySchema.parse(await github('repos/wisejotta/JARVIS-AIOS-repo'));const tree=treeSchema.parse(await github(`repos/wisejotta/JARVIS-AIOS-repo/git/trees/${encodeURIComponent(repo.default_branch)}?recursive=1`));
 return {...repo,commit:tree.sha,fileCount:tree.tree.filter(f=>f.type==='blob').length,truncated:tree.truncated,apiRoutes:tree.tree.filter(f=>f.path.startsWith('app/api/')&&f.path.endsWith('/route.ts')).map(f=>f.path.replace('app','').replace('/route.ts','')),hasFrontend:tree.tree.some(f=>/^app\/(page|layout)\.(tsx|jsx)$/.test(f.path)),files:tree.tree.filter(f=>f.type==='blob').slice(0,100).map(f=>f.path)};
}
