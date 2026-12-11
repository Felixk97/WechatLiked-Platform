export function staffInvitationOrigin(env=process.env){
 if(env.TALLY_STAFF_LINKS_ENABLED!=='true'||env.TALLY_DATABASE_PREVIEW!=='true'||env.ADMIN_WORKSPACE_SQL!=='true'||env.TALLY_REQUIRE_MFA==='true')return null;
 try{const u=new URL(env.TALLY_STAFF_ORIGIN);if(u.protocol!=='https:'||['app.netlify.com','netlify.com','www.netlify.com'].includes(u.hostname)||u.username||u.password||u.port||u.pathname!=='/'||u.search||u.hash||u.origin===env.TALLY_ALLOWED_ORIGIN)return null;return u.origin;}catch{return null;}
}
