import React, { useState, useEffect, useRef } from 'react';
import { Play, Pause, RotateCcw, Plus, Cpu, Activity } from 'lucide-react';

const MinixScheduler = () => {
  const [processes, setProcesses] = useState([]);
  const [processIdCounter, setProcessIdCounter] = useState(1);
  const [currentTime, setCurrentTime] = useState(0);
  const [isRunning, setIsRunning] = useState(false);
  const [currentProcess, setCurrentProcess] = useState(null);
  const [timeline, setTimeline] = useState([]);
  const [contextSwitches, setContextSwitches] = useState(0);
  const [timeQuantum, setTimeQuantum] = useState(3);
  const [speed, setSpeed] = useState(500);
  const [currentQuantumUsed, setCurrentQuantumUsed] = useState(0);
  const [algorithm, setAlgorithm] = useState('priority-rr');
  const canvasRef = useRef(null);

  // Matrix rain effect
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    
    const ctx = canvas.getContext('2d');
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    
    const chars = '01アイウエオカキクケコサシスセソタチツテトナニヌネノハヒフヘホマミムメモヤユヨラリルレロワヲン';
    const fontSize = 14;
    const columns = canvas.width / fontSize;
    const drops = Array(Math.floor(columns)).fill(1);
    
    const draw = () => {
      ctx.fillStyle = 'rgba(0, 0, 0, 0.05)';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      
      ctx.fillStyle = '#0F0';
      ctx.font = fontSize + 'px monospace';
      
      for (let i = 0; i < drops.length; i++) {
        const text = chars[Math.floor(Math.random() * chars.length)];
        ctx.fillText(text, i * fontSize, drops[i] * fontSize);
        
        if (drops[i] * fontSize > canvas.height && Math.random() > 0.975) {
          drops[i] = 0;
        }
        drops[i]++;
      }
    };
    
    const interval = setInterval(draw, 33);
    return () => clearInterval(interval);
  }, []);

  // Initialize with sample processes
  useEffect(() => {
    const initialProcesses = [];
    for (let i = 0; i < 5; i++) {
      const burstTime = Math.floor(Math.random() * 8) + 3;
      const priorities = ['high', 'medium', 'low'];
      const priority = priorities[Math.floor(Math.random() * priorities.length)];
      initialProcesses.push({
        id: `P${i + 1}`,
        burstTime,
        remainingTime: burstTime,
        priority,
        status: 'ready',
        arrivalTime: 0,
        startTime: null,
        endTime: null,
        completionTime: 0,
        turnaroundTime: 0,
        waitingTime: 0
      });
    }
    setProcesses(initialProcesses);
    setProcessIdCounter(6);
  }, []);

  // Helper to advance round robin queue while preserving original order
  const getNextRoundRobin = (processList, currentProc, predicate = () => true) => {
    const eligible = processList
      .map((proc, index) => ({ proc, index }))
      .filter(({ proc }) => proc.status === 'ready' && predicate(proc));

    if (eligible.length === 0) return null;
    if (!currentProc || !predicate(currentProc)) {
      return eligible[0].proc;
    }

    const currentIndex = eligible.findIndex(({ proc }) => proc.id === currentProc.id);
    if (currentIndex === -1) {
      return eligible[0].proc;
    }

    const nextIndex = (currentIndex + 1) % eligible.length;
    return eligible[nextIndex].proc;
  };

  // Algorithm-specific process selection functions
  const selectNextProcess = (updatedProcesses, currentProc) => {
    const readyProcesses = updatedProcesses.filter(p => p.status === 'ready');
    if (readyProcesses.length === 0) return null;

    switch(algorithm) {
      case 'fcfs':
        // First Come First Serve - select oldest arrival time
        return readyProcesses.reduce((earliest, p) =>
          p.arrivalTime < earliest.arrivalTime ? p : earliest
        );

      case 'sjf':
        // Shortest Job First (non-preemptive) - select shortest burst time
        return readyProcesses.reduce((shortest, p) =>
          p.burstTime < shortest.burstTime ? p : shortest
        );

      case 'srtf':
        // Shortest Remaining Time First (preemptive) - select shortest remaining time
        return readyProcesses.reduce((shortest, p) =>
          p.remainingTime < shortest.remainingTime ? p : shortest
        );

      case 'rr':
        // True Round Robin - rotate to the next ready process
        return getNextRoundRobin(updatedProcesses, currentProc);

      case 'priority':
        // Non-preemptive Priority Scheduling
        const highPrio = readyProcesses.filter(p => p.priority === 'high');
        const medPrio = readyProcesses.filter(p => p.priority === 'medium');
        const lowPrio = readyProcesses.filter(p => p.priority === 'low');
        const nextByPriority = highPrio[0] || medPrio[0] || lowPrio[0];
        // If same priority, use FCFS
        return nextByPriority;

      case 'priority-rr':
        // Priority-based Round Robin (original algorithm)
        const priorityLevels = ['high', 'medium', 'low'];
        for (const level of priorityLevels) {
          const candidate = getNextRoundRobin(
            updatedProcesses,
            currentProc,
            proc => proc.priority === level
          );
          if (candidate) {
            return candidate;
          }
        }
        return null;

      default:
        return readyProcesses[0];
    }
  };

  const shouldPreempt = (currentProc, updatedProcesses) => {
    if (!currentProc) return true;

    switch(algorithm) {
      case 'fcfs':
      case 'sjf':
      case 'priority':
        // Non-preemptive algorithms - only switch when process completes
        return currentProc.remainingTime <= 0;

      case 'rr':
      case 'priority-rr':
        // Preemptive with quantum - switch on quantum expiry or completion
        return currentQuantumUsed >= timeQuantum || currentProc.remainingTime <= 0;

      case 'srtf':
        // Preemptive - check if a shorter job arrived
        const readyProcesses = updatedProcesses.filter(p => p.status === 'ready');
        const shorterExists = readyProcesses.some(p => p.remainingTime < currentProc.remainingTime);
        return shorterExists || currentProc.remainingTime <= 0;

      default:
        return currentQuantumUsed >= timeQuantum || currentProc.remainingTime <= 0;
    }
  };

  // Scheduling logic
  useEffect(() => {
    if (!isRunning) return;
    
    const interval = setInterval(() => {
      setProcesses(prevProcesses => {
        let updatedProcesses = [...prevProcesses];
        let newCurrentProcess = currentProcess;
        let newQuantumUsed = currentQuantumUsed;
        let newTimeline = [...timeline];
        let newContextSwitches = contextSwitches;

        // Check if need to switch process
        if (!newCurrentProcess || shouldPreempt(newCurrentProcess, updatedProcesses)) {
          if (newCurrentProcess && newCurrentProcess.remainingTime > 0) {
            const idx = updatedProcesses.findIndex(p => p.id === newCurrentProcess.id);
            if (idx !== -1) {
              updatedProcesses[idx] = { ...updatedProcesses[idx], status: 'ready' };
            }
          }

          // Get next process using selected algorithm
          newCurrentProcess = selectNextProcess(updatedProcesses, newCurrentProcess);
          newQuantumUsed = 0;

          if (newCurrentProcess) {
            newContextSwitches++;
            const idx = updatedProcesses.findIndex(p => p.id === newCurrentProcess.id);
            if (idx !== -1) {
              const proc = updatedProcesses[idx];
              updatedProcesses[idx] = {
                ...proc,
                status: 'running',
                startTime: proc.startTime ?? currentTime
              };
            }
          }
        }
        
        // Execute current process
        if (newCurrentProcess) {
          const idx = updatedProcesses.findIndex(p => p.id === newCurrentProcess.id);
          if (idx !== -1) {
            updatedProcesses[idx] = {
              ...updatedProcesses[idx],
              remainingTime: updatedProcesses[idx].remainingTime - 1
            };
            newCurrentProcess = updatedProcesses[idx];
          }
          
          newQuantumUsed++;
          newTimeline.push({
            process: newCurrentProcess.id,
            time: currentTime,
            priority: newCurrentProcess.priority
          });
          
          if (newCurrentProcess.remainingTime === 0) {
            const idx = updatedProcesses.findIndex(p => p.id === newCurrentProcess.id);
            if (idx !== -1) {
              updatedProcesses[idx] = {
                ...updatedProcesses[idx],
                status: 'completed',
                completionTime: currentTime + 1,
                endTime: currentTime + 1,
                turnaroundTime: (currentTime + 1) - updatedProcesses[idx].arrivalTime,
                waitingTime: ((currentTime + 1) - updatedProcesses[idx].arrivalTime) - updatedProcesses[idx].burstTime
              };
            }
            newCurrentProcess = null;
          }
        } else {
          newTimeline.push({ process: 'IDLE', time: currentTime, priority: 'idle' });
        }
        
        setCurrentProcess(newCurrentProcess);
        setCurrentQuantumUsed(newQuantumUsed);
        setTimeline(newTimeline);
        setContextSwitches(newContextSwitches);
        setCurrentTime(prev => prev + 1);
        
        // Check if all completed
        if (updatedProcesses.every(p => p.status === 'completed')) {
          setIsRunning(false);
        }
        
        return updatedProcesses;
      });
    }, speed);
    
    return () => clearInterval(interval);
  }, [isRunning, currentProcess, currentQuantumUsed, timeQuantum, speed, currentTime, timeline, contextSwitches, algorithm]);

  const addProcess = () => {
    const burstTime = Math.floor(Math.random() * 8) + 3;
    const priorities = ['high', 'medium', 'low'];
    const priority = priorities[Math.floor(Math.random() * priorities.length)];
    
    setProcesses(prev => [...prev, {
      id: `P${processIdCounter}`,
      burstTime,
      remainingTime: burstTime,
      priority,
      status: 'ready',
      arrivalTime: currentTime,
      startTime: null,
      endTime: null,
      completionTime: 0,
      turnaroundTime: 0,
      waitingTime: 0
    }]);
    setProcessIdCounter(prev => prev + 1);
  };

  const reset = () => {
    setIsRunning(false);
    setProcesses([]);
    setProcessIdCounter(1);
    setCurrentTime(0);
    setCurrentProcess(null);
    setTimeline([]);
    setContextSwitches(0);
    setCurrentQuantumUsed(0);
  };

  const getPriorityColor = (priority) => {
    switch(priority) {
      case 'high': return 'from-red-500 to-red-700';
      case 'medium': return 'from-yellow-500 to-yellow-700';
      case 'low': return 'from-green-500 to-green-700';
      default: return 'from-gray-500 to-gray-700';
    }
  };

  const getPriorityGlow = (priority) => {
    switch(priority) {
      case 'high': return 'shadow-red-500/50';
      case 'medium': return 'shadow-yellow-500/50';
      case 'low': return 'shadow-green-500/50';
      default: return '';
    }
  };

  const completedProcesses = processes.filter(p => p.status === 'completed');
  const avgWaitTime = completedProcesses.length > 0 
    ? (completedProcesses.reduce((sum, p) => sum + p.waitingTime, 0) / completedProcesses.length).toFixed(2)
    : 0;
  const avgTurnaround = completedProcesses.length > 0
    ? (completedProcesses.reduce((sum, p) => sum + p.turnaroundTime, 0) / completedProcesses.length).toFixed(2)
    : 0;
  const cpuUtilization = currentTime > 0
    ? ((timeline.filter(t => t.process !== 'IDLE').length / currentTime) * 100).toFixed(1)
    : 0;
  const throughput = currentTime > 0 ? (completedProcesses.length / currentTime).toFixed(3) : 0;

  return (
    <div className="min-h-screen bg-black text-green-400 font-mono relative overflow-hidden">
      <canvas ref={canvasRef} className="fixed top-0 left-0 w-full h-full opacity-20 pointer-events-none" />
      
      <div className="relative z-10 p-6 max-w-7xl mx-auto">
        {/* Header */}
        <div className="text-center mb-8">
          <h1 className="text-5xl font-bold mb-2 text-green-400 animate-pulse" style={{textShadow: '0 0 20px #0F0, 0 0 40px #0F0'}}>
            {'> MINIX_OS_SCHEDULER.EXE'} // JSX Expression
          </h1>
          <p className="text-xl text-green-500">
            {algorithm === 'fcfs' && 'First Come First Serve (FCFS)'}
            {algorithm === 'sjf' && 'Shortest Job First (SJF) - Non-Preemptive'}
            {algorithm === 'srtf' && 'Shortest Remaining Time First (SRTF) - Preemptive'}
            {algorithm === 'rr' && 'Round Robin (RR)'}
            {algorithm === 'priority' && 'Priority Scheduling - Non-Preemptive'}
            {algorithm === 'priority-rr' && 'Priority-Based Round Robin'}
          </p>
          <div className="mt-2 text-green-600 text-sm">SYSTEM STATUS: {isRunning ? '[ACTIVE]' : '[STANDBY]'}</div>
        </div>

        {/* Control Panel */}
        <div className="bg-black border-2 border-green-500 rounded-lg p-6 mb-6 shadow-lg shadow-green-500/50">
          <div className="flex flex-wrap gap-4 items-center justify-center">
            <div className="flex items-center gap-2 border border-green-500 px-4 py-2 rounded-lg">
              <label>ALGORITHM:</label>
              <select
                value={algorithm}
                onChange={(e) => setAlgorithm(e.target.value)}
                disabled={isRunning}
                className="bg-black border border-green-400 px-2 py-1 rounded text-green-400 disabled:opacity-50"
              >
                <option value="fcfs">FCFS</option>
                <option value="sjf">SJF</option>
                <option value="srtf">SRTF</option>
                <option value="rr">Round Robin</option>
                <option value="priority">Priority</option>
                <option value="priority-rr">Priority-RR</option>
              </select>
            </div>

            <button
              onClick={addProcess}
              className="flex items-center gap-2 px-6 py-3 bg-gradient-to-r from-green-600 to-green-800 rounded-lg border border-green-400 hover:shadow-lg hover:shadow-green-500/50 transition-all"
            >
              <Plus size={20} /> ADD_PROCESS
            </button>
            
            <button
              onClick={() => setIsRunning(true)}
              disabled={isRunning || processes.length === 0}
              className="flex items-center gap-2 px-6 py-3 bg-gradient-to-r from-green-600 to-green-800 rounded-lg border border-green-400 hover:shadow-lg hover:shadow-green-500/50 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <Play size={20} /> START
            </button>
            
            <button
              onClick={() => setIsRunning(false)}
              disabled={!isRunning}
              className="flex items-center gap-2 px-6 py-3 bg-gradient-to-r from-yellow-600 to-yellow-800 rounded-lg border border-yellow-400 hover:shadow-lg hover:shadow-yellow-500/50 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <Pause size={20} /> PAUSE
            </button>
            
            <button
              onClick={reset}
              className="flex items-center gap-2 px-6 py-3 bg-gradient-to-r from-red-600 to-red-800 rounded-lg border border-red-400 hover:shadow-lg hover:shadow-red-500/50 transition-all"
            >
              <RotateCcw size={20} /> RESET
            </button>

            {(algorithm === 'rr' || algorithm === 'priority-rr') && (
              <div className="flex items-center gap-2 border border-green-500 px-4 py-2 rounded-lg">
                <label>QUANTUM:</label>
                <input
                  type="number"
                  value={timeQuantum}
                  onChange={(e) => setTimeQuantum(parseInt(e.target.value))}
                  className="w-16 bg-black border border-green-400 px-2 py-1 rounded text-green-400"
                  min="1"
                  max="10"
                />
              </div>
            )}

            <div className="flex items-center gap-2 border border-green-500 px-4 py-2 rounded-lg">
              <label>SPEED_MS:</label>
              <input
                type="number"
                value={speed}
                onChange={(e) => setSpeed(parseInt(e.target.value))}
                className="w-20 bg-black border border-green-400 px-2 py-1 rounded text-green-400"
                min="100"
                max="2000"
                step="100"
              />
            </div>
          </div>
        </div>

        {/* Main Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-6">
          {/* Priority Queues or Single Ready Queue */}
          <div className="bg-black border-2 border-green-500 rounded-lg p-6 shadow-lg shadow-green-500/30">
            <h2 className="text-2xl font-bold mb-4 flex items-center gap-2">
              <Activity size={24} /> {(algorithm === 'priority' || algorithm === 'priority-rr') ? 'READY_QUEUES' : 'READY_QUEUE'}
            </h2>

            {(algorithm === 'priority' || algorithm === 'priority-rr') ? (
              // Show priority queues for priority-based algorithms
              ['high', 'medium', 'low'].map(priority => {
                const queueProcesses = processes.filter(p => p.priority === priority && p.status === 'ready');
                const priorityLabel = priority.toUpperCase();
                const borderColor = priority === 'high' ? 'border-red-500' : priority === 'medium' ? 'border-yellow-500' : 'border-green-500';

                return (
                  <div key={priority} className="mb-4">
                    <div className={`text-sm mb-2 ${priority === 'high' ? 'text-red-400' : priority === 'medium' ? 'text-yellow-400' : 'text-green-400'}`}>
                      [{priorityLabel}_PRIORITY]
                    </div>
                    <div className={`min-h-20 border-2 ${borderColor} rounded-lg p-3 bg-black/50`}>
                      <div className="flex flex-wrap gap-2">
                        {queueProcesses.map(p => (
                          <div
                            key={p.id}
                            className={`px-4 py-2 rounded-lg bg-gradient-to-r ${getPriorityColor(p.priority)} border-2 border-white/30 shadow-lg ${getPriorityGlow(p.priority)}`}
                          >
                            <div className="font-bold">{p.id}</div>
                            <div className="text-xs">{p.remainingTime}/{p.burstTime}</div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                );
              })
            ) : (
              // Show single ready queue for non-priority algorithms
              <div className="mb-4">
                <div className="text-sm mb-2 text-green-400">
                  [READY_PROCESSES]
                </div>
                <div className="min-h-20 border-2 border-green-500 rounded-lg p-3 bg-black/50">
                  <div className="flex flex-wrap gap-2">
                    {processes.filter(p => p.status === 'ready').map(p => (
                      <div
                        key={p.id}
                        className="px-4 py-2 rounded-lg bg-gradient-to-r from-green-600 to-green-800 border-2 border-white/30 shadow-lg shadow-green-500/50"
                      >
                        <div className="font-bold">{p.id}</div>
                        <div className="text-xs">{p.remainingTime}/{p.burstTime}</div>
                        {(algorithm === 'sjf' || algorithm === 'srtf') && (
                          <div className="text-xs text-green-300">BT:{p.burstTime}</div>
                        )}
                        {algorithm === 'fcfs' && (
                          <div className="text-xs text-green-300">AT:{p.arrivalTime}</div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* CPU Display */}
          <div className="bg-black border-2 border-green-500 rounded-lg p-6 shadow-lg shadow-green-500/30">
            <h2 className="text-2xl font-bold mb-4 flex items-center gap-2">
              <Cpu size={24} /> CPU_STATUS
            </h2>
            
            <div className={`rounded-lg p-8 text-center ${currentProcess && (algorithm === 'priority' || algorithm === 'priority-rr') ? `bg-gradient-to-br ${getPriorityColor(currentProcess.priority)} shadow-2xl` : currentProcess ? 'bg-gradient-to-br from-green-700 to-green-900 shadow-2xl' : 'bg-gradient-to-br from-gray-700 to-gray-900'} border-4 border-white/30`}>
              <div className="text-sm mb-2">EXECUTING:</div>
              {currentProcess ? (
                <>
                  <div className="text-6xl font-bold mb-4">{currentProcess.id}</div>
                  <div className="text-xl mb-2">REMAINING: {currentProcess.remainingTime}/{currentProcess.burstTime}</div>
                  {(algorithm === 'rr' || algorithm === 'priority-rr') && (
                    <div className="text-lg">QUANTUM: {currentQuantumUsed}/{timeQuantum}</div>
                  )}
                  {(algorithm === 'priority' || algorithm === 'priority-rr') && (
                    <div className="text-sm mt-2 opacity-75">PRIORITY: {currentProcess.priority.toUpperCase()}</div>
                  )}
                  {algorithm === 'fcfs' && (
                    <div className="text-sm mt-2 opacity-75">ARRIVAL: {currentProcess.arrivalTime}</div>
                  )}
                  {(algorithm === 'sjf' || algorithm === 'srtf') && (
                    <div className="text-sm mt-2 opacity-75">BURST: {currentProcess.burstTime}</div>
                  )}
                </>
              ) : (
                <div className="text-4xl opacity-50 py-8">[ IDLE ]</div>
              )}
            </div>

            <div className="grid grid-cols-2 gap-4 mt-6">
              <div className="border-2 border-green-500 rounded-lg p-4 text-center bg-black/50">
                <div className="text-3xl font-bold text-green-400">{currentTime}</div>
                <div className="text-xs mt-1">CLOCK_CYCLES</div>
              </div>
              <div className="border-2 border-green-500 rounded-lg p-4 text-center bg-black/50">
                <div className="text-3xl font-bold text-green-400">{contextSwitches}</div>
                <div className="text-xs mt-1">CONTEXT_SWITCHES</div>
              </div>
            </div>
          </div>
        </div>

        {/* Gantt Chart */}
        <div className="bg-black border-2 border-green-500 rounded-lg p-6 mb-6 shadow-lg shadow-green-500/30">
          <h2 className="text-2xl font-bold mb-4">EXECUTION_TIMELINE</h2>
          <div className="overflow-x-auto">
            <div className="flex gap-1 min-w-max">
              {timeline.slice(-40).map((entry, idx) => {
                let bgColor;
                if (entry.process === 'IDLE') {
                  bgColor = 'bg-gray-600';
                } else if (algorithm === 'priority' || algorithm === 'priority-rr') {
                  bgColor = entry.priority === 'high' ? 'bg-red-600' :
                           entry.priority === 'medium' ? 'bg-yellow-600' :
                           entry.priority === 'low' ? 'bg-green-600' : 'bg-green-600';
                } else {
                  bgColor = 'bg-green-600';
                }
                return (
                  <div
                    key={idx}
                    className={`${bgColor} px-3 py-4 text-center text-sm font-bold border border-white/30 min-w-[60px]`}
                    title={`Time: ${entry.time}`}
                  >
                    {entry.process}
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Process Table */}
        <div className="bg-black border-2 border-green-500 rounded-lg p-6 mb-6 shadow-lg shadow-green-500/30 overflow-x-auto">
          <h2 className="text-2xl font-bold mb-4">PROCESS_CONTROL_BLOCKS</h2>
          <table className="w-full">
            <thead>
              <tr className="border-b-2 border-green-500">
                <th className="px-4 py-2 text-left">PID</th>
                {(algorithm === 'priority' || algorithm === 'priority-rr') && (
                  <th className="px-4 py-2 text-left">PRIORITY</th>
                )}
                <th className="px-4 py-2 text-left">ARRIVAL</th>
                <th className="px-4 py-2 text-left">START</th>
                <th className="px-4 py-2 text-left">END</th>
                <th className="px-4 py-2 text-left">BURST</th>
                <th className="px-4 py-2 text-left">REMAINING</th>
                <th className="px-4 py-2 text-left">STATUS</th>
                <th className="px-4 py-2 text-left">TURNAROUND</th>
                <th className="px-4 py-2 text-left">WAITING</th>
              </tr>
            </thead>
            <tbody>
              {processes.map(p => (
                <tr key={p.id} className="border-b border-green-500/30 hover:bg-green-900/20">
                  <td className="px-4 py-2 font-bold">{p.id}</td>
                  {(algorithm === 'priority' || algorithm === 'priority-rr') && (
                    <td className={`px-4 py-2 ${p.priority === 'high' ? 'text-red-400' : p.priority === 'medium' ? 'text-yellow-400' : 'text-green-400'}`}>
                      {p.priority.toUpperCase()}
                    </td>
                  )}
                  <td className="px-4 py-2">{p.arrivalTime}</td>
                  <td className="px-4 py-2">{p.startTime ?? '-'}</td>
                  <td className="px-4 py-2">{p.endTime ?? '-'}</td>
                  <td className="px-4 py-2">{p.burstTime}</td>
                  <td className="px-4 py-2">{p.remainingTime}</td>
                  <td className={`px-4 py-2 font-bold ${p.status === 'running' ? 'text-green-400' : p.status === 'completed' ? 'text-gray-500' : 'text-yellow-400'}`}>
                    {p.status.toUpperCase()}
                  </td>
                  <td className="px-4 py-2">{p.turnaroundTime || '-'}</td>
                  <td className="px-4 py-2">{p.status === 'completed' ? p.waitingTime : '-'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Metrics */}
        <div className="bg-black border-2 border-green-500 rounded-lg p-6 shadow-lg shadow-green-500/30">
          <h2 className="text-2xl font-bold mb-4">PERFORMANCE_METRICS</h2>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div className="border-2 border-green-500 rounded-lg p-4 text-center bg-gradient-to-br from-green-900/30 to-black">
              <div className="text-3xl font-bold text-green-400">{avgWaitTime}</div>
              <div className="text-xs mt-1">AVG_WAIT_TIME</div>
            </div>
            <div className="border-2 border-green-500 rounded-lg p-4 text-center bg-gradient-to-br from-green-900/30 to-black">
              <div className="text-3xl font-bold text-green-400">{avgTurnaround}</div>
              <div className="text-xs mt-1">AVG_TURNAROUND</div>
            </div>
            <div className="border-2 border-green-500 rounded-lg p-4 text-center bg-gradient-to-br from-green-900/30 to-black">
              <div className="text-3xl font-bold text-green-400">{cpuUtilization}%</div>
              <div className="text-xs mt-1">CPU_UTILIZATION</div>
            </div>
            <div className="border-2 border-green-500 rounded-lg p-4 text-center bg-gradient-to-br from-green-900/30 to-black">
              <div className="text-3xl font-bold text-green-400">{throughput}</div>
              <div className="text-xs mt-1">THROUGHPUT</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default MinixScheduler;
