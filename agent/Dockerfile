FROM node:20-alpine

WORKDIR /app

COPY package*.json ./
RUN npm install --production

COPY agent.js ./

# Create mock log files for simulation
RUN mkdir -p /var/log/nginx
RUN touch /var/log/auth.log /var/log/nginx/access.log /var/log/syslog

CMD ["node", "agent.js"]
