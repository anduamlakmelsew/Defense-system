/**
 * Enhanced Log Parser for Real-World Log Formats
 * Parses raw log lines into structured objects for detection engine
 */

// SSH Authentication Patterns
const SSH_FAILED = /Failed password for (?:invalid user )?(\S+) from ([\d.]+) port (\d+) ssh2?/;
const SSH_ACCEPTED = /Accepted password for (\S+) from ([\d.]+) port (\d+) ssh2?/;
const SSH_INVALID = /Invalid user (\S+) from ([\d.]+)/;
const SSH_ROOT_LOGIN = /Accepted (?:password|publickey) for root from ([\d.]+)/;
const SSH_DISCONNECT = /Received disconnect from ([\d.]+) port \d+:\d+: (?:.*)/;

// Sudo/Privilege Escalation Patterns
const SUDO_COMMAND = /sudo:\s+(\S+)\s*:.*COMMAND=(.*)/;
const SUDO_FAIL = /sudo:.*authentication failure.*user=(\S+)/;
const SU_FAILED = /su: FAILED SU \(to (\S+)\) (\S+) on/;

// Web Server Log Patterns (Common Log Format and Combined)
const NGINX_LOG = /^([\d.]+) - (\S+) \[([^\]]+)\] "([^"]*)" (\d+) (\d+) "([^"]*)" "([^"]*)"/;
const APACHE_LOG = /^([\d.]+) - (\S+) \[([^\]]+)\] "([^"]*)" (\d+) (\d+)/;

// Advanced Web Attack Patterns
const SQL_INJECTION_PATTERNS = [
  /(?:'|\%27)(?:\s*(?:or|and)\s*(?:'|\%27)?(?:\d+|true|false)(?:'|\%27)?(?:\s*=\s*(?:'|\%27)?(?:\d+|true|false)(?:'|\%27)?)?|\s*(?:union|select|insert|update|delete|drop|create|alter|exec|execute)\s)/i,
  /(?:union\s+(?:all\s+)?select|select\s+.*\s+from|insert\s+into|update\s+.*\s+set|delete\s+from)/i,
  /(?:'|\%27)\s*(?:or|and)\s*(?:'|\%27)?(?:1\s*=\s*1|true|false)(?:'|\%27)?/i,
  /(?:drop\s+table|truncate\s+table|alter\s+table)/i,
  /(?:exec\s*\(|execute\s*\(|sp_executesql)/i,
  /(?:;|\%3b)\s*(?:drop|delete|insert|update|create|alter)/i
];

const XSS_PATTERNS = [
  /<script[^>]*>.*?<\/script>/i,
  /javascript\s*:/i,
  /on(?:load|error|click|mouseover|focus|blur)\s*=/i,
  /<(?:img|iframe|object|embed|svg)[^>]*(?:src|data)\s*=\s*["']?(?:javascript|data:text\/html)/i,
  /(?:alert|confirm|prompt|eval)\s*\(/i,
  /<(?:script|iframe|object|embed|svg|img)[^>]*>/i,
  /(?:document\.cookie|window\.location|document\.location)/i
];

const PATH_TRAVERSAL_PATTERNS = [
  /(?:\.\.\/|\.\.\\|%2e%2e%2f|%2e%2e%5c)/i,
  /(?:\/etc\/passwd|\/etc\/shadow|\/etc\/hosts|\/proc\/version|\/proc\/self\/environ)/i,
  /(?:c:\\windows\\system32|c:\\boot\.ini|c:\\windows\\win\.ini)/i,
  /(?:\.\.%2f|\.\.%5c|%252e%252e%252f)/i,
  /(?:file:\/\/|php:\/\/|zip:\/\/|data:\/\/)/i
];

const COMMAND_INJECTION_PATTERNS = [
  /(?:;|\||\&\&|\|\|)\s*(?:cat|ls|pwd|id|whoami|uname|ps|netstat|ifconfig|ping|nslookup|dig)/i,
  /(?:`|%60).*(?:`|%60)/,
  /\$\([^)]*\)/,
  /(?:nc|netcat|telnet|ssh|curl|wget)\s+[\d.]+/i,
  /(?:\/bin\/|\/usr\/bin\/|\/sbin\/)(?:sh|bash|csh|ksh|zsh|dash)/i
];

// System Log Patterns
const SYSLOG_PROCESS = /(\w+\[\d+\]):/;
const REVERSE_SHELL_PATTERNS = [
  /bash\s+-i\s+>&\s+\/dev\/tcp/,
  /nc\s+-e\s+\/bin\/bash/,
  /python.*socket.*subprocess/,
  /\/dev\/tcp\//,
  /mkfifo.*nc.*bash/,
  /perl.*socket.*exec/,
  /ruby.*socket.*exec/
];

// Enhanced Auth Log Parser
function parseAuthLog(line) {
  let match;
  const timestamp = extractTimestamp(line);

  // SSH Failed Login
  match = line.match(SSH_FAILED);
  if (match) {
    return {
      type: 'ssh_failed',
      user: match[1],
      ip: match[2],
      port: parseInt(match[3]),
      timestamp,
      severity: match[1] === 'root' ? 'critical' : 'high',
      raw: line
    };
  }

  // SSH Successful Login
  match = line.match(SSH_ACCEPTED);
  if (match) {
    return {
      type: 'ssh_accepted',
      user: match[1],
      ip: match[2],
      port: parseInt(match[3]),
      timestamp,
      severity: match[1] === 'root' ? 'high' : 'medium',
      raw: line
    };
  }

  // SSH Invalid User
  match = line.match(SSH_INVALID);
  if (match) {
    return {
      type: 'ssh_invalid_user',
      user: match[1],
      ip: match[2],
      timestamp,
      severity: 'high',
      raw: line
    };
  }

  // Root Login Detection
  match = line.match(SSH_ROOT_LOGIN);
  if (match) {
    return {
      type: 'ssh_root_login',
      user: 'root',
      ip: match[1],
      timestamp,
      severity: 'critical',
      raw: line
    };
  }

  // Sudo Command
  match = line.match(SUDO_COMMAND);
  if (match) {
    return {
      type: 'sudo_command',
      user: match[1],
      command: match[2],
      timestamp,
      severity: isDangerousCommand(match[2]) ? 'critical' : 'medium',
      raw: line
    };
  }

  // Sudo Authentication Failure
  match = line.match(SUDO_FAIL);
  if (match) {
    return {
      type: 'sudo_fail',
      user: match[1],
      timestamp,
      severity: 'high',
      raw: line
    };
  }

  // SU Failed
  match = line.match(SU_FAILED);
  if (match) {
    return {
      type: 'su_failed',
      target_user: match[1],
      user: match[2],
      timestamp,
      severity: 'high',
      raw: line
    };
  }

  return { type: 'auth_other', timestamp, raw: line };
}

// Enhanced Web Log Parser
function parseWebLog(line) {
  let match;
  const timestamp = extractTimestamp(line);

  // Try Nginx format first
  match = line.match(NGINX_LOG);
  if (!match) {
    // Try Apache format
    match = line.match(APACHE_LOG);
  }

  if (!match) {
    return { type: 'web_other', timestamp, raw: line };
  }

  const ip = match[1];
  const user = match[2] !== '-' ? match[2] : null;
  const request = match[4] || '';
  const status = parseInt(match[5]) || 0;
  const size = parseInt(match[6]) || 0;
  const referer = match[7] || '';
  const userAgent = match[8] || '';

  // Parse request method, path, and protocol
  const requestParts = request.split(' ');
  const method = requestParts[0] || '';
  const path = requestParts[1] || '';
  const protocol = requestParts[2] || '';

  // Detect attack types
  const attackTypes = [];
  
  // SQL Injection Detection
  if (detectSQLInjection(request + ' ' + referer)) {
    attackTypes.push('sqli');
  }

  // XSS Detection
  if (detectXSS(request + ' ' + referer)) {
    attackTypes.push('xss');
  }

  // Path Traversal Detection
  if (detectPathTraversal(request)) {
    attackTypes.push('path_traversal');
  }

  // Command Injection Detection
  if (detectCommandInjection(request)) {
    attackTypes.push('command_injection');
  }

  // Determine severity based on attack types and status
  let severity = 'low';
  if (attackTypes.length > 0) {
    severity = attackTypes.includes('sqli') ? 'critical' : 'high';
  } else if (status >= 400 && status < 500) {
    severity = 'medium';
  } else if (status >= 500) {
    severity = 'high';
  }

  return {
    type: 'web_request',
    ip,
    user,
    method,
    path,
    protocol,
    status,
    size,
    referer,
    userAgent,
    request,
    attackTypes,
    attackType: attackTypes[0] || null, // Primary attack type for compatibility
    timestamp,
    severity,
    raw: line
  };
}

// Enhanced System Log Parser
function parseSysLog(line) {
  const timestamp = extractTimestamp(line);

  // Detect reverse shell indicators
  for (const pattern of REVERSE_SHELL_PATTERNS) {
    if (pattern.test(line)) {
      return {
        type: 'reverse_shell',
        timestamp,
        severity: 'critical',
        raw: line
      };
    }
  }

  // Process identification
  const processMatch = line.match(SYSLOG_PROCESS);
  const process = processMatch ? processMatch[1] : null;

  return {
    type: 'sys_other',
    process,
    timestamp,
    severity: 'low',
    raw: line
  };
}

// Attack Detection Functions
function detectSQLInjection(text) {
  const decoded = decodeURIComponent(text.toLowerCase());
  return SQL_INJECTION_PATTERNS.some(pattern => pattern.test(decoded));
}

function detectXSS(text) {
  const decoded = decodeURIComponent(text.toLowerCase());
  return XSS_PATTERNS.some(pattern => pattern.test(decoded));
}

function detectPathTraversal(text) {
  const decoded = decodeURIComponent(text.toLowerCase());
  return PATH_TRAVERSAL_PATTERNS.some(pattern => pattern.test(decoded));
}

function detectCommandInjection(text) {
  const decoded = decodeURIComponent(text.toLowerCase());
  return COMMAND_INJECTION_PATTERNS.some(pattern => pattern.test(decoded));
}

function isDangerousCommand(command) {
  const dangerous = [
    '/etc/passwd', '/etc/shadow', '/etc/hosts',
    'rm -rf', 'dd if=', 'mkfs', 'fdisk',
    'iptables', 'ufw', 'firewall-cmd',
    'systemctl', 'service', 'init',
    'crontab', 'at ', 'batch',
    'nc ', 'netcat', 'telnet', 'ssh',
    'curl', 'wget', 'python', 'perl', 'ruby',
    'gcc', 'make', 'cmake'
  ];
  
  return dangerous.some(cmd => command.toLowerCase().includes(cmd));
}

function parseLog(source, line) {
  if (!line || !line.trim()) return null;
  
  // Create base log object with timestamp extraction
  const baseLog = {
    raw: line,
    timestamp: extractTimestamp(line) || new Date(),
    source: source
  };

  switch (source) {
    case 'auth': return { ...baseLog, ...parseAuthLog(line) };
    case 'nginx': 
    case 'apache':
    case 'web': return { ...baseLog, ...parseWebLog(line) };
    case 'syslog':
    case 'system': return { ...baseLog, ...parseSysLog(line) };
    default: return { ...baseLog, type: 'unknown' };
  }
}

function extractTimestamp(line) {
  // Try to extract timestamp from common log formats
  const patterns = [
    // Syslog format: Dec 25 10:30:45
    { regex: /^(\w{3}\s+\d{1,2}\s+\d{2}:\d{2}:\d{2})/, format: 'syslog' },
    // ISO format: 2024-12-25T10:30:45
    { regex: /(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})/, format: 'iso' },
    // Nginx format: [25/Dec/2024:10:30:45 +0000]
    { regex: /\[(\d{2}\/\w{3}\/\d{4}:\d{2}:\d{2}:\d{2}\s+[+-]\d{4})\]/, format: 'nginx' },
    // Apache format: [Wed Dec 25 10:30:45.123456 2024]
    { regex: /\[(\w{3}\s+\w{3}\s+\d{2}\s+\d{2}:\d{2}:\d{2}(?:\.\d+)?\s+\d{4})\]/, format: 'apache' }
  ];

  for (const { regex, format } of patterns) {
    const match = line.match(regex);
    if (match) {
      try {
        let dateStr = match[1];
        
        // Handle syslog format (add current year)
        if (format === 'syslog') {
          const currentYear = new Date().getFullYear();
          dateStr = `${dateStr} ${currentYear}`;
        }
        
        // Handle nginx format (convert to standard format)
        if (format === 'nginx') {
          dateStr = dateStr.replace(/(\d{2})\/(\w{3})\/(\d{4}):/, '$1 $2 $3 ');
        }
        
        const parsed = new Date(dateStr);
        if (!isNaN(parsed.getTime())) {
          return parsed;
        }
      } catch (e) {
        // If parsing fails, continue to next pattern
        continue;
      }
    }
  }
  return null;
}

module.exports = { 
  parseLog, 
  parseAuthLog, 
  parseWebLog, 
  parseSysLog, 
  extractTimestamp,
  detectSQLInjection,
  detectXSS,
  detectPathTraversal,
  detectCommandInjection
};
