// Node 24 on some memory-constrained Windows hosts can make uv_os_get_passwd
// fail before tsx starts. tsx needs only a stable temporary-directory suffix.
const os = require('node:os');
const original = os.userInfo;
os.userInfo = (...args) => {
  try { return original(...args); }
  catch (error) {
    if (error && error.code === 'ERR_SYSTEM_ERROR' && error.info?.syscall === 'uv_os_get_passwd') {
      const username = process.env.USERNAME || 'agentflow';
      return { username, uid:-1, gid:-1, shell:null, homedir:process.env.USERPROFILE || process.cwd() };
    }
    throw error;
  }
};
